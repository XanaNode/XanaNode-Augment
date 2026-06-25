import { useListSessions, useDeleteSession, getListSessionsQueryKey } from "@workspace/api-client-react";
import { Link } from "wouter";
import { FileText, Plus, Search, Trash2, ArrowRight, BookOpen } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

function StatusPill({ status }: { status: string }) {
  const map: Record<string, { bg: string; color: string; label: string }> = {
    ready:      { bg: "rgba(85,214,190,0.12)", color: "#55d6be",  label: "Ready" },
    extracting: { bg: "rgba(139,211,255,0.12)", color: "#8bd3ff", label: "Extracting…" },
    pending:    { bg: "rgba(148,163,184,0.1)", color: "#94a3b8",  label: "Pending" },
    failed:     { bg: "rgba(255,107,107,0.12)", color: "#ff6b6b", label: "Failed" },
  };
  const s = map[status] ?? map.pending;
  return (
    <span
      className="text-[0.65rem] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded"
      style={{ background: s.bg, color: s.color }}
    >
      {s.label}
    </span>
  );
}

export default function SessionsList() {
  const { data: sessions, isLoading } = useListSessions();
  const deleteSession = useDeleteSession();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState("");

  const filteredSessions = sessions?.filter((s) =>
    s.title.toLowerCase().includes(search.toLowerCase())
  );

  const handleDelete = async (e: React.MouseEvent, id: number) => {
    e.preventDefault();
    if (!confirm("Are you sure you want to delete this session?")) return;
    deleteSession.mutate(
      { id },
      {
        onSuccess: () => {
          toast({ title: "Session deleted" });
          queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
        },
      }
    );
  };

  return (
    <div className="p-6 md:p-10 max-w-5xl mx-auto w-full space-y-8 animate-in fade-in duration-500">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1
            className="text-4xl font-bold tracking-tight"
            style={{ fontFamily: "var(--app-font-serif)" }}
          >
            Reading Table
          </h1>
          <p className="mt-2 text-sm" style={{ color: "var(--xana-text-muted)" }}>
            Your document analysis sessions.
          </p>
        </div>
        <Link
          href="/sessions/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors self-start sm:self-auto"
          style={{ background: "var(--xana-accent)", color: "#04201a" }}
        >
          <Plus className="w-4 h-4" />
          New Session
        </Link>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search
          className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4"
          style={{ color: "var(--xana-text-muted)" }}
        />
        <input
          className="w-full h-10 pl-10 pr-4 rounded-lg text-sm border outline-none transition-colors"
          style={{
            background: "var(--xana-surface)",
            borderColor: "var(--xana-panel-border)",
            color: "var(--xana-text)",
          }}
          placeholder="Search sessions…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* List */}
      {isLoading ? (
        <div className="space-y-4">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" style={{ background: "var(--xana-surface)" }} />
          ))}
        </div>
      ) : filteredSessions?.length === 0 ? (
        <div
          className="text-center py-24 rounded-xl border border-dashed"
          style={{ borderColor: "var(--xana-panel-border)", color: "var(--xana-text-muted)" }}
        >
          <BookOpen className="w-10 h-10 mx-auto mb-4 opacity-40" />
          <h3 className="text-lg font-semibold mb-2" style={{ fontFamily: "var(--app-font-serif)" }}>
            No sessions found
          </h3>
          <p className="text-sm max-w-sm mx-auto">
            Start a new session by pasting text or a URL to extract structured knowledge.
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {filteredSessions?.map((session) => (
            <Link key={session.id} href={`/sessions/${session.id}`} className="block group">
              <div
                className="rounded-xl border p-4 sm:p-5 flex items-center gap-4 transition-all duration-200"
                style={{
                  background: "var(--xana-surface)",
                  borderColor: "var(--xana-panel-border)",
                }}
              >
                <div className="flex-1 min-w-0 space-y-1.5">
                  <h3
                    className="font-semibold text-lg leading-tight truncate transition-colors group-hover:text-[var(--xana-accent)]"
                    style={{ fontFamily: "var(--app-font-serif)" }}
                  >
                    {session.title}
                  </h3>
                  <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: "var(--xana-text-muted)" }}>
                    <span className="flex items-center gap-1">
                      <FileText className="w-3 h-3" />
                      {session.sourceType}
                    </span>
                    <span>{new Date(session.createdAt).toLocaleDateString()}</span>
                    <StatusPill status={session.status} />
                    <span className="font-semibold" style={{ color: "var(--xana-accent)" }}>
                      {session.acceptedCount} accepted
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-none">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="opacity-0 group-hover:opacity-100 transition-opacity"
                    style={{ color: "var(--xana-text-muted)" }}
                    onClick={(e) => handleDelete(e, session.id)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center transition-colors"
                    style={{ background: "var(--xana-surface-elevated)" }}
                  >
                    <ArrowRight className="w-4 h-4" style={{ color: "var(--xana-text-muted)" }} />
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
