"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { API_KEY_HEADER, DEFAULT_MODEL, MODEL_OPTIONS, isModelOption, type ModelId } from "@/lib/ai/models";

const KEY_STORAGE = "resumecraft.anthropicKey";
const MODEL_STORAGE = "resumecraft.model";

/**
 * The visitor's own Anthropic key and model choice. The key lives only in this browser:
 * sessionStorage by default (gone when the tab closes), localStorage if "remember" is ticked.
 */
export function useApiKeySettings() {
  const [apiKey, setApiKeyState] = useState("");
  const [remember, setRememberState] = useState(false);
  const [model, setModelState] = useState<ModelId>(DEFAULT_MODEL);

  useEffect(() => {
    const saved = localStorage.getItem(KEY_STORAGE);
    if (saved) {
      setApiKeyState(saved);
      setRememberState(true);
    } else {
      setApiKeyState(sessionStorage.getItem(KEY_STORAGE) || "");
    }
    const savedModel = localStorage.getItem(MODEL_STORAGE);
    if (isModelOption(savedModel)) setModelState(savedModel);
  }, []);

  function persist(key: string, keep: boolean) {
    localStorage.removeItem(KEY_STORAGE);
    sessionStorage.removeItem(KEY_STORAGE);
    if (key) (keep ? localStorage : sessionStorage).setItem(KEY_STORAGE, key);
  }

  return {
    apiKey,
    remember,
    model,
    setApiKey(key: string) {
      setApiKeyState(key);
      persist(key.trim(), remember);
    },
    setRemember(keep: boolean) {
      setRememberState(keep);
      persist(apiKey.trim(), keep);
    },
    setModel(id: ModelId) {
      setModelState(id);
      localStorage.setItem(MODEL_STORAGE, id);
    },
    forget() {
      setApiKeyState("");
      persist("", false);
    },
  };
}

type Settings = ReturnType<typeof useApiKeySettings>;

export function ApiKeyCard({ settings, required }: { settings: Settings; required: boolean }) {
  const { apiKey, remember, model, setApiKey, setRemember, setModel, forget } = settings;
  const [show, setShow] = useState(false);
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<{ ok: boolean; message: string } | null>(null);

  async function testKey() {
    setChecking(true);
    setCheck(null);
    try {
      const res = await fetch("/api/key-check", { method: "POST", headers: { [API_KEY_HEADER]: apiKey.trim() } });
      const data = await res.json().catch(() => ({}));
      setCheck(res.ok ? { ok: true, message: "Anthropic accepted this key." } : { ok: false, message: data?.error || "Key check failed." });
    } catch {
      setCheck({ ok: false, message: "Couldn't reach the server to check the key." });
    } finally {
      setChecking(false);
    }
  }

  return (
    <Card>
      <CardContent className="p-6 space-y-3">
        <label htmlFor="anthropic-key" className="flex items-center gap-2 text-sm font-medium">
          <KeyRound className="h-4 w-4" /> Your Anthropic API key
          {!required && <span className="text-muted-foreground font-normal">(optional when the server has its own key)</span>}
        </label>
        <div className="flex gap-2">
          <Input
            id="anthropic-key"
            type={show ? "text" : "password"}
            placeholder="sk-ant-..."
            autoComplete="off"
            spellCheck={false}
            value={apiKey}
            onChange={(e) => {
              setApiKey(e.target.value);
              setCheck(null);
            }}
          />
          <Button type="button" variant="outline" size="icon" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide key" : "Show key"}>
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </Button>
          <Button type="button" variant="outline" onClick={testKey} disabled={!apiKey.trim() || checking}>
            {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : "Test key"}
          </Button>
        </div>
        {check && (
          <p className={`text-xs ${check.ok ? "text-green-600" : "text-destructive"}`} role="status">
            {check.ok && <CheckCircle2 className="inline h-3.5 w-3.5 mr-1" />}
            {check.message}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Remember on this device
          </label>
          {apiKey && (
            <button type="button" className="underline text-muted-foreground" onClick={forget}>
              Forget key
            </button>
          )}
          <label className="flex items-center gap-2">
            Model
            <select
              value={model}
              onChange={(e) => isModelOption(e.target.value) && setModel(e.target.value)}
              className="rounded-md border bg-background px-2 py-1"
            >
              {MODEL_OPTIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.hint})
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          Usage is billed to your own Anthropic account. The key stays in this browser and goes over HTTPS with each request, which
          the server passes to Anthropic; it is never stored or logged on the server.{" "}
          <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer" className="underline inline-flex items-center gap-0.5">
            Get a key <ExternalLink className="h-3 w-3" />
          </a>
        </p>
      </CardContent>
    </Card>
  );
}
