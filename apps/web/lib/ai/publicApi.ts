import Anthropic from "@anthropic-ai/sdk";
import { NextResponse, type NextRequest } from "next/server";
import { TailorError } from "@/lib/ai/aiService";
import { API_KEY_HEADER, looksLikeAnthropicKey } from "@/lib/ai/models";
import { checkApiRate, checkTailorRate } from "@/lib/rateLimit";

/**
 * Public deployment: every visitor must bring their own Anthropic key, and the server's
 * ANTHROPIC_API_KEY (if one is set) is never used for them. REQUIRE_USER_API_KEY is read at
 * runtime; NEXT_PUBLIC_SHOWCASE_MODE is baked in at build time.
 */
export function isPublicDeployment(): boolean {
  return process.env.REQUIRE_USER_API_KEY === "true" || process.env.NEXT_PUBLIC_SHOWCASE_MODE === "true";
}

/**
 * Reads the visitor's key from the request header. Returns the key, `undefined` when the
 * server may use its own key (local use only), or a ready error response.
 */
export function resolveApiKey(req: NextRequest): { key: string | undefined } | { response: NextResponse } {
  const key = req.headers.get(API_KEY_HEADER)?.trim() || "";
  if (key) {
    if (!looksLikeAnthropicKey(key)) {
      return { response: jsonError(400, "That doesn't look like an Anthropic API key. Keys start with sk-ant-.") };
    }
    return { key };
  }
  if (isPublicDeployment()) {
    return { response: jsonError(401, "Add your Anthropic API key at the top of the page to tailor a resume.") };
  }
  return { key: undefined };
}

function clientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

/**
 * Soft per-IP limit on the public deployment, to protect the server's CPU (file parsing,
 * .docx generation). Visitors pay for their own Claude usage. Not applied to local use.
 */
export async function limitPublicRequest(req: NextRequest, bucket: "tailor" | "key-check"): Promise<NextResponse | null> {
  if (!isPublicDeployment()) return null;
  const id = `${bucket}:${clientIp(req)}`;
  const r = bucket === "tailor" ? await checkTailorRate(id) : await checkApiRate(id);
  if (r.ok) return null;
  const retryAfter = Math.max(1, Math.ceil((r.reset - Date.now()) / 1000));
  const res = jsonError(429, "Too many requests from your network. Please wait a while and try again.");
  res.headers.set("Retry-After", String(retryAfter));
  return res;
}

export function jsonError(status: number, error: string): NextResponse {
  return NextResponse.json({ error }, { status });
}

function apiMessage(err: InstanceType<typeof Anthropic.APIError>): string {
  const body = err.error as { error?: { message?: unknown } } | undefined;
  return typeof body?.error?.message === "string" ? body.error.message : err.message;
}

/** Maps an error to a status and a message that is safe and useful to show the visitor. */
export function toClientError(err: unknown): { status: number; message: string } {
  if (err instanceof TailorError) return { status: err.status, message: err.message };
  if (err instanceof Anthropic.AuthenticationError) {
    return { status: 401, message: "Anthropic rejected this API key. Check it at console.anthropic.com/settings/keys." };
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return { status: 403, message: `This API key isn't allowed to do that: ${apiMessage(err)}` };
  }
  if (err instanceof Anthropic.NotFoundError) {
    return { status: 404, message: `Anthropic couldn't find that (is the model available to your account?): ${apiMessage(err)}` };
  }
  if (err instanceof Anthropic.RateLimitError) {
    return { status: 429, message: "Your Anthropic key hit its rate limit. Wait a minute and try again." };
  }
  if (err instanceof Anthropic.BadRequestError) {
    // e.g. "Your credit balance is too low to access the Anthropic API."
    return { status: 400, message: apiMessage(err) };
  }
  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    return { status: 504, message: "Timed out waiting for Claude. Try again, or pick a faster model." };
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return { status: 502, message: "Couldn't reach the Anthropic API. Please try again." };
  }
  if (err instanceof Anthropic.InternalServerError) {
    return { status: 503, message: "Anthropic's API is busy right now. Please try again in a moment." };
  }
  if (err instanceof Anthropic.APIError) {
    return { status: err.status ?? 502, message: apiMessage(err) };
  }
  if (err instanceof Error && err.message) return { status: 500, message: err.message };
  return { status: 500, message: "Something went wrong. Please try again." };
}
