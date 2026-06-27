import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Cpu, Link2, ScanSearch, Shapes } from "lucide-react";

interface ApiKeyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ApiKeyModal({ open, onOpenChange }: ApiKeyModalProps) {
  const cards = [
    {
      icon: Cpu,
      title: "Local-only parsing",
      body: "Extraction stays inside Augment and uses deterministic heuristics instead of hosted model calls.",
    },
    {
      icon: Shapes,
      title: "Node candidates",
      body: "It proposes concepts, claims, people, places, organizations, questions, and other XanaNode record types.",
    },
    {
      icon: Link2,
      title: "Relationship hints",
      body: "It derives typed links from sentence structure so review starts with a graph-shaped draft instead of flat text.",
    },
    {
      icon: ScanSearch,
      title: "Human review first",
      body: "Everything stays reviewable. You decide what becomes a real XanaNode-compatible record.",
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-2xl"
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
            Local Extraction
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          <p className="text-sm leading-6" style={{ color: "var(--xana-text-muted)" }}>
            Augment currently uses local NLP only. It looks for candidate nodes, relationship hints,
            source fragments, and claim-like sentences without sending your text to a hosted service.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            {cards.map((item) => (
              <div
                key={item.title}
                className="rounded-lg border p-3"
                style={{
                  borderColor: "var(--xana-panel-border)",
                  background: "rgba(16, 25, 36, 0.72)",
                }}
              >
                <item.icon className="mb-2 h-4 w-4" style={{ color: "var(--xana-accent)" }} />
                <p className="text-sm font-semibold" style={{ color: "var(--xana-text)" }}>
                  {item.title}
                </p>
                <p className="mt-1 text-xs leading-5" style={{ color: "var(--xana-text-muted)" }}>
                  {item.body}
                </p>
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-1">
            <button
              onClick={() => onOpenChange(false)}
              className="rounded-md px-3 py-1.5 text-xs"
              style={{ color: "var(--xana-text-muted)" }}
            >
              Close
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
