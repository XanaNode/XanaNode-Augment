import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Sparkles, Cpu, Eye, EyeOff, Trash2 } from "lucide-react";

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

interface ApiKeyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ApiKeyModal({ open, onOpenChange }: ApiKeyModalProps) {
  const { key, save } = useApiKey();
  const [draft, setDraft] = useState(key);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(localStorage.getItem(STORAGE_KEY) ?? "");
      setShowKey(false);
    }
  }, [open]);

  function handleSave() {
    save(draft);
    onOpenChange(false);
  }

  function handleClear() {
    save("");
    setDraft("");
  }

  const hasKey = Boolean(draft.trim());
  const isAiMode = Boolean((localStorage.getItem(STORAGE_KEY) ?? "").trim());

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
          <div className="grid grid-cols-2 gap-3">
            <div
              className="rounded-lg p-3 border text-center space-y-1.5"
              style={{
                borderColor: isAiMode ? "var(--xana-panel-border)" : "var(--xana-accent-border)",
                background: isAiMode ? "transparent" : "var(--xana-accent-soft)",
              }}
            >
              <Cpu className="w-5 h-5 mx-auto" style={{ color: isAiMode ? "var(--xana-text-muted)" : "var(--xana-accent)" }} />
              <p className="text-xs font-medium" style={{ color: isAiMode ? "var(--xana-text-muted)" : "var(--xana-accent)" }}>
                Local NLP
              </p>
              <p className="text-[0.65rem]" style={{ color: "var(--xana-text-muted)" }}>
                Free · Offline · Instant
              </p>
            </div>
            <div
              className="rounded-lg p-3 border text-center space-y-1.5"
              style={{
                borderColor: isAiMode ? "var(--xana-accent-border)" : "var(--xana-panel-border)",
                background: isAiMode ? "var(--xana-accent-soft)" : "transparent",
              }}
            >
              <Sparkles className="w-5 h-5 mx-auto" style={{ color: isAiMode ? "var(--xana-accent)" : "var(--xana-text-muted)" }} />
              <p className="text-xs font-medium" style={{ color: isAiMode ? "var(--xana-accent)" : "var(--xana-text-muted)" }}>
                Claude AI
              </p>
              <p className="text-[0.65rem]" style={{ color: "var(--xana-text-muted)" }}>
                Your key · Richer results
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium" style={{ color: "var(--xana-text-muted)" }}>
              Anthropic API Key <span style={{ color: "var(--xana-text-muted)" }}>(optional)</span>
            </label>
            <div className="relative">
              <Input
                type={showKey ? "text" : "password"}
                placeholder="sk-ant-..."
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="pr-10 font-mono text-sm"
                style={{
                  background: "var(--xana-bg)",
                  border: "1px solid var(--xana-panel-border)",
                  color: "var(--xana-text)",
                }}
                onKeyDown={(e) => e.key === "Enter" && handleSave()}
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
            <p className="text-[0.67rem]" style={{ color: "var(--xana-text-muted)" }}>
              Stored only in your browser. Never sent to our servers. Leave blank to use free local NLP.
            </p>
          </div>

          <div className="flex items-center gap-2 pt-1">
            {hasKey && (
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
            <Button
              onClick={handleSave}
              className="px-4 py-1.5 text-xs rounded-md font-semibold"
              style={{
                background: "var(--xana-accent)",
                color: "#04201a",
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
