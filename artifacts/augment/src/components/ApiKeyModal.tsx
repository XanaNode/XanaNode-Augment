import { useState, useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Sparkles, Cpu, Eye, EyeOff, Trash2, ExternalLink, CheckCircle2, Zap } from "lucide-react";

const STORAGE_KEY = "xana_api_key";

export function useApiKey() {
  const [key, setKey] = useState<string>(() => localStorage.getItem(STORAGE_KEY) ?? "");

  function save(newKey: string) {
    const trimmed = newKey.trim();
    if (trimmed) {
      localStorage.setItem(STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
    setKey(trimmed);
  }

  return { key, save };
}

export function getStoredApiKey(): string {
  return localStorage.getItem(STORAGE_KEY) ?? "";
}

export function getExtractionMode(): "local" | "replit" | "user-key" {
  const k = localStorage.getItem(STORAGE_KEY) ?? "";
  if (!k) return "local";
  if (k === "replit") return "replit";
  return "user-key";
}

interface ApiKeyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ApiKeyModal({ open, onOpenChange }: ApiKeyModalProps) {
  const { key, save } = useApiKey();
  const [draft, setDraft] = useState(key);
  const [showKey, setShowKey] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const currentMode = getExtractionMode();

  useEffect(() => {
    if (open) {
      const stored = localStorage.getItem(STORAGE_KEY) ?? "";
      setDraft(stored === "replit" ? "" : stored);
      setShowKey(false);
      setJustSaved(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  function handleSaveAndClose(keyToSave: string) {
    save(keyToSave);
    setJustSaved(true);
    setTimeout(() => onOpenChange(false), 500);
  }

  function handleSelectReplit() {
    handleSaveAndClose("replit");
  }

  function handleSelectLocal() {
    handleSaveAndClose("");
    setDraft("");
  }

  function handleSaveUserKey() {
    handleSaveAndClose(draft);
  }

  function handleClear() {
    save("");
    setDraft("");
    setJustSaved(false);
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  function handleKeyChange(value: string) {
    setDraft(value);
    if (value.trim().startsWith("sk-ant-") && value.trim().length > 20) {
      handleSaveAndClose(value.trim());
    }
  }

  const hasUserKey = Boolean(draft.trim());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-md"
        style={{
          background: "var(--xana-surface)",
          border: "1px solid var(--xana-panel-border)",
          color: "var(--xana-text)",
        }}
      >
        <DialogHeader>
          <DialogTitle
            className="text-base font-semibold"
            style={{ fontFamily: "var(--app-font-serif)", color: "var(--xana-accent)" }}
          >
            Extraction Mode
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5 pt-1">
          {/* Three mode cards */}
          <div className="grid grid-cols-3 gap-2">
            {/* Local NLP */}
            <button
              type="button"
              onClick={handleSelectLocal}
              className="rounded-lg p-3 border text-center space-y-1.5 transition-all"
              style={{
                borderColor: currentMode === "local" ? "var(--xana-accent-border)" : "var(--xana-panel-border)",
                background: currentMode === "local" ? "var(--xana-accent-soft)" : "transparent",
                cursor: "pointer",
              }}
            >
              <Cpu className="w-5 h-5 mx-auto" style={{ color: currentMode === "local" ? "var(--xana-accent)" : "var(--xana-text-muted)" }} />
              <p className="text-xs font-medium" style={{ color: currentMode === "local" ? "var(--xana-accent)" : "var(--xana-text-muted)" }}>
                Local NLP
              </p>
              <p className="text-[0.6rem]" style={{ color: "var(--xana-text-muted)" }}>
                Free · Instant
              </p>
            </button>

            {/* Replit AI */}
            <button
              type="button"
              onClick={handleSelectReplit}
              className="rounded-lg p-3 border text-center space-y-1.5 transition-all"
              style={{
                borderColor: currentMode === "replit" ? "var(--xana-accent-border)" : "var(--xana-panel-border)",
                background: currentMode === "replit" ? "var(--xana-accent-soft)" : "transparent",
                cursor: "pointer",
              }}
            >
              <Zap className="w-5 h-5 mx-auto" style={{ color: currentMode === "replit" ? "var(--xana-accent)" : "var(--xana-text-muted)" }} />
              <p className="text-xs font-medium" style={{ color: currentMode === "replit" ? "var(--xana-accent)" : "var(--xana-text-muted)" }}>
                Replit AI
              </p>
              <p className="text-[0.6rem]" style={{ color: "var(--xana-text-muted)" }}>
                Built-in · Claude
              </p>
            </button>

            {/* Your key */}
            <button
              type="button"
              onClick={() => inputRef.current?.focus()}
              className="rounded-lg p-3 border text-center space-y-1.5 transition-all"
              style={{
                borderColor: currentMode === "user-key" ? "var(--xana-accent-border)" : "var(--xana-panel-border)",
                background: currentMode === "user-key" ? "var(--xana-accent-soft)" : "transparent",
                cursor: "pointer",
              }}
            >
              <Sparkles className="w-5 h-5 mx-auto" style={{ color: currentMode === "user-key" ? "var(--xana-accent)" : "var(--xana-text-muted)" }} />
              <p className="text-xs font-medium" style={{ color: currentMode === "user-key" ? "var(--xana-accent)" : "var(--xana-text-muted)" }}>
                Your Key
              </p>
              <p className="text-[0.6rem]" style={{ color: "var(--xana-text-muted)" }}>
                sk-ant-…
              </p>
            </button>
          </div>

          {/* Key input */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium" style={{ color: "var(--xana-text-muted)" }}>
                Anthropic API Key <span style={{ opacity: 0.6 }}>(optional)</span>
              </label>
              <a
                href="https://console.anthropic.com/settings/keys"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-[0.67rem] transition-opacity hover:opacity-80"
                style={{ color: "var(--xana-accent)" }}
              >
                Get a key <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="relative">
              <Input
                ref={inputRef}
                type={showKey ? "text" : "password"}
                placeholder="Paste sk-ant-… to use your own key"
                value={draft}
                onChange={(e) => handleKeyChange(e.target.value)}
                className="pr-10 font-mono text-sm"
                style={{
                  background: "var(--xana-bg)",
                  border: `1px solid ${justSaved ? "var(--xana-accent)" : "var(--xana-panel-border)"}`,
                  color: "var(--xana-text)",
                  transition: "border-color 0.2s",
                }}
                onKeyDown={(e) => e.key === "Enter" && handleSaveUserKey()}
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2"
                style={{ color: "var(--xana-text-muted)" }}
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {justSaved ? (
              <p className="text-[0.67rem] flex items-center gap-1" style={{ color: "var(--xana-accent)" }}>
                <CheckCircle2 className="w-3 h-3" /> Saved
              </p>
            ) : (
              <p className="text-[0.67rem]" style={{ color: "var(--xana-text-muted)" }}>
                Stored only in your browser. Never sent to our servers.
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 pt-1">
            {hasUserKey && !justSaved && (
              <button
                onClick={handleClear}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-colors"
                style={{ color: "var(--xana-text-muted)", background: "rgba(255,100,100,0.08)" }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear key
              </button>
            )}
            <div className="flex-1" />
            <button
              onClick={() => onOpenChange(false)}
              className="px-3 py-1.5 text-xs rounded-md"
              style={{ color: "var(--xana-text-muted)" }}
            >
              Cancel
            </button>
            {hasUserKey && !justSaved && (
              <Button
                onClick={handleSaveUserKey}
                className="px-4 py-1.5 text-xs rounded-md font-semibold"
                style={{ background: "var(--xana-accent)", color: "#04201a" }}
              >
                Save key
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
