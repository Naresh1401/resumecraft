// Models a visitor can pick on the public page. Kept free of SDK imports so the
// client bundle can use it too.
export const MODEL_OPTIONS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", hint: "best quality" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", hint: "faster, cheaper" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", hint: "fastest, cheapest" },
] as const;

export type ModelId = (typeof MODEL_OPTIONS)[number]["id"];

export const DEFAULT_MODEL: ModelId = "claude-opus-5-5";

export function isModelOption(value: unknown): value is ModelId {
  return MODEL_OPTIONS.some((m) => m.id === value);
}

// Header the browser uses to send the visitor's own key with each request.
export const API_KEY_HEADER = "x-anthropic-api-key";

// Cheap shape check before any network call. Anthropic API keys start with "sk-ant-".
export function looksLikeAnthropicKey(key: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(key);
}
