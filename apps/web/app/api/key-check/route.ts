import Anthropic from "@anthropic-ai/sdk";
import { NextResponse, type NextRequest } from "next/server";
import { API_KEY_HEADER, looksLikeAnthropicKey } from "@/lib/ai/models";
import { jsonError, limitPublicRequest, toClientError } from "@/lib/ai/publicApi";

export const runtime = "nodejs";

// Checks a visitor's key without spending tokens: listing models is free.
// The key comes in a header (never the URL) and is not stored or logged.
export async function POST(req: NextRequest) {
  const limited = await limitPublicRequest(req, "key-check");
  if (limited) return limited;

  const key = req.headers.get(API_KEY_HEADER)?.trim() || "";
  if (!looksLikeAnthropicKey(key)) {
    return jsonError(400, "That doesn't look like an Anthropic API key. Keys start with sk-ant-.");
  }
  try {
    const client = new Anthropic({ apiKey: key, maxRetries: 0, timeout: 15_000 });
    await client.models.list({ limit: 1 });
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const { status, message } = toClientError(err);
    return jsonError(status, message);
  }
}
