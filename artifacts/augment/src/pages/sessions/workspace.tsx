import {
  useGetSession,
  useListCandidates,
  useExtractCandidates,
  useUpdateCandidate,
  useSuggestRelationships,
  getListCandidatesQueryKey,
  getGetSessionQueryKey,
  getGetSessionStatsQueryKey,
} from "@workspace/api-client-react";
import { Link, useParams } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  Check,
  X,
  BrainCircuit,
  Download,
  RefreshCw,
  ChevronLeft,
  GitMerge,
  ArrowRight,
  Sparkles,
  FileText,
  ListChecks,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getNodeColor } from "@/lib/node-colors";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import type { Candidate } from "@workspace/api-client-react";

const RELATIONSHIP_COLORS: Record<string, { bg: string; color: string }> = {
  influences:   { bg: "rgba(167,139,250,0.12)", color: "#a78bfa" },
  contradicts:  { bg: "rgba(255,107,107,0.12)", color: "#ff6b6b" },
  supports:     { bg: "rgba(85,214,190,0.12)",  color: "#55d6be" },
  cites:        { bg: "rgba(139,211,255,0.15)", color: "#8bd3ff" },
  defines:      { bg: "rgba(255,209,102,0.14)", color: "#ffd166" },
  explains:     { bg: "rgba(6,182,212,0.12)",   color: "#06b6d4" },
  questions:    { bg: "rgba(251,133,0,0.12)",   color: "#fb8500" },
  authored:     { bg: "rgba(139,211,255,0.15)", color: "#8bd3ff" },
  mentions:     { bg: "rgba(148,163,184,0.1)",  color: "#94a3b8" },
  related_to:   { bg: "rgba(148,163,184,0.1)",  color: "#94a3b8" },
  responds_to:  { bg: "rgba(85,214,190,0.12)",  color: "#55d6be" },
  extends:      { bg: "rgba(240,171,252,0.12)", color: "#f0abfc" },
  parallel_to:  { bg: "rgba(6,182,212,0.12)",   color: "#06b6d4" },
};

function ReviewFooter({
  candidate,
  onReview,
  isPending,
}: {
  candidate: Candidate;
  onReview: (id: number, status: "accepted" | "rejected") => void;
  isPending: boolean;
}) {
  return (
    <div
      className="border-t flex items-center justify-between px-4 py-2.5"
      style={{ borderColor: "var(--xana-panel-border)", background: "rgba(0,0,0,0.15)" }}
    >
      <div className="text-xs font-mono" style={{ color: "var(--xana-text-muted)" }}>
        {candidate.status !== "pending" && (
          <span className="capitalize">{candidate.status}</span>
        )}
      </div>
      <div className="flex gap-2">
        <button
          disabled={isPending}
          onClick={() => onReview(candidate.id, "rejected")}
          className="flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium transition-all"
          style={{
            background: candidate.status === "rejected" ? "rgba(255,107,107,0.2)" : "transparent",
            color: candidate.status === "rejected" ? "#ff6b6b" : "var(--xana-text-muted)",
            border: `1px solid ${candidate.status === "rejected" ? "rgba(255,107,107,0.4)" : "transparent"}`,
          }}
        >
          <X className="w-3.5 h-3.5" /> Reject
        </button>
        <button
          disabled={isPending}
          onClick={() => onReview(candidate.id, "accepted")}
          className="flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium transition-all"
          style={{
            background: candidate.status === "accepted" ? "var(--xana-accent-soft)" : "transparent",
            color: candidate.status === "accepted" ? "var(--xana-accent)" : "var(--xana-text-muted)",
            border: `1px solid ${candidate.status === "accepted" ? "var(--xana-accent-border)" : "transparent"}`,
          }}
        >
          <Check className="w-3.5 h-3.5" /> Accept
        </button>
      </div>
    </div>
  );
}

function RelationshipCard({
  candidate,
  allCandidates,
  onReview,
  isPending,
}: {
  candidate: Candidate;
  allCandidates: Candidate[];
  onReview: (id: number, status: "accepted" | "rejected") => void;
  isPending: boolean;
}) {
  const fromNode = candidate.fromCandidateId != null
    ? allCandidates.find((c) => c.id === candidate.fromCandidateId)
    : null;
  const toNode = candidate.toCandidateId != null
    ? allCandidates.find((c) => c.id === candidate.toCandidateId)
    : null;

  const relStyle = RELATIONSHIP_COLORS[candidate.relationshipType ?? ""] ?? {
    bg: "rgba(148,163,184,0.1)",
    color: "#94a3b8",
  };

  return (
    <div
      className="w-full min-w-0 rounded-xl border overflow-hidden transition-all duration-200"
      style={{
        background: "var(--xana-surface)",
        borderColor: "var(--xana-panel-border)",
      }}
    >
      <div className="p-4 min-w-0">
        <div className="flex items-start justify-between gap-2 mb-3">
          <span
            className="text-xs font-mono font-medium px-2 py-0.5 rounded-md flex-none"
            style={{ background: relStyle.bg, color: relStyle.color }}
          >
            {candidate.relationshipType ?? "relationship"}
          </span>
          <span
            className="text-xs font-mono flex-none"
            style={{ color: "var(--xana-text-muted)" }}
            title="Confidence"
          >
            {(candidate.confidence * 100).toFixed(0)}%
          </span>
        </div>

        {(fromNode || toNode) && (
          <div className="flex items-center gap-1.5 mb-3 text-sm min-w-0 overflow-hidden">
            {fromNode && (
              <span
                className="font-medium truncate min-w-0 flex-1"
                title={fromNode.title}
                style={{ color: "var(--xana-text)" }}
              >
                {fromNode.title}
              </span>
            )}
            <ArrowRight className="w-3.5 h-3.5 flex-none shrink-0" style={{ color: "var(--xana-text-muted)" }} />
            {toNode && (
              <span
                className="font-medium truncate min-w-0 flex-1 text-right"
                title={toNode.title}
                style={{ color: "var(--xana-text)" }}
              >
                {toNode.title}
              </span>
            )}
          </div>
        )}

        <h3
          className="text-base font-semibold leading-snug mb-2 break-words"
          style={{ fontFamily: "var(--app-font-serif)", color: "var(--xana-text)" }}
        >
          {candidate.title}
        </h3>
        {candidate.summary && (
          <p className="text-sm leading-relaxed break-words" style={{ color: "var(--xana-text-muted)" }}>
            {candidate.summary}
          </p>
        )}
      </div>
      <ReviewFooter candidate={candidate} onReview={onReview} isPending={isPending} />
    </div>
  );
}

function NodeCard({
  candidate,
  onReview,
  isPending,
}: {
  candidate: Candidate;
  onReview: (id: number, status: "accepted" | "rejected") => void;
  isPending: boolean;
}) {
  return (
    <div
      className="w-full min-w-0 rounded-xl border overflow-hidden transition-all duration-200"
      style={{
        background: "var(--xana-surface)",
        borderColor: "var(--xana-panel-border)",
      }}
    >
      <div className="p-4 min-w-0">
        <div className="flex items-start justify-between gap-2 mb-3">
          <span
            className={`text-xs font-mono font-medium px-2 py-0.5 rounded-md border flex-none ${getNodeColor(candidate.nodeType)}`}
          >
            {candidate.nodeType ?? candidate.kind}
          </span>
          <span
            className="text-xs font-mono flex-none"
            style={{ color: "var(--xana-text-muted)" }}
            title="Confidence Score"
          >
            {(candidate.confidence * 100).toFixed(0)}%
          </span>
        </div>

        <h3
          className="text-lg font-semibold leading-snug mb-2 break-words"
          style={{ fontFamily: "var(--app-font-serif)", color: "var(--xana-text)" }}
        >
          {candidate.title}
        </h3>

        {candidate.summary && (
          <p className="text-sm leading-relaxed mb-3 break-words" style={{ color: "var(--xana-text-muted)" }}>
            {candidate.summary}
          </p>
        )}

        {candidate.sourceFragment && (
          <blockquote
            className="border-l-2 pl-4 py-1 my-3 text-sm italic rounded-r-md break-words"
            style={{
              borderColor: "var(--xana-accent-border)",
              background: "var(--xana-accent-soft)",
              color: "var(--xana-text-muted)",
              fontFamily: "var(--app-font-serif)",
            }}
          >
            "{candidate.sourceFragment}"
          </blockquote>
        )}
      </div>
      <ReviewFooter candidate={candidate} onReview={onReview} isPending={isPending} />
    </div>
  );
}

export default function SessionWorkspace() {
  const { id } = useParams();
  const sessionId = Number(id);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<"pending" | "accepted" | "rejected" | "all">("pending");
  // Mobile: "source" | "queue"
  const [mobileTab, setMobileTab] = useState<"source" | "queue">("queue");

  const { data: session, isLoading: sessionLoading } = useGetSession(sessionId, {
    query: { enabled: !!sessionId, queryKey: getGetSessionQueryKey(sessionId) },
  });
  const { data: candidates, isLoading: candidatesLoading } = useListCandidates(sessionId, {
    query: { enabled: !!sessionId, queryKey: getListCandidatesQueryKey(sessionId) },
  });
  const extractCandidates = useExtractCandidates();
  const updateCandidate = useUpdateCandidate();
  const suggestRelationships = useSuggestRelationships();

  const allCandidates = candidates ?? [];
  const nodeCandidates = allCandidates.filter((c) => c.kind === "node");
  const relCandidates = allCandidates.filter((c) => c.kind === "relationship");
  const pendingNodes = nodeCandidates.filter((c) => c.status === "pending");
  const acceptedNodes = nodeCandidates.filter((c) => c.status === "accepted");
  const pendingRels = relCandidates.filter((c) => c.status === "pending");

  const showSuggestBanner =
    session?.status === "ready" &&
    nodeCandidates.length > 0 &&
    pendingNodes.length === 0 &&
    acceptedNodes.length >= 2 &&
    pendingRels.length === 0;

  const filteredCandidates = allCandidates.filter((c) =>
    filter === "all" ? true : c.status === filter
  );

  const handleExtract = () => {
    extractCandidates.mutate(
      { id: sessionId },
      {
        onSuccess: () => {
          toast({ title: "Extraction started" });
          queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(sessionId) });
          queryClient.invalidateQueries({ queryKey: getListCandidatesQueryKey(sessionId) });
        },
      }
    );
  };

  const handleSuggestRelationships = () => {
    suggestRelationships.mutate(
      { id: sessionId },
      {
        onSuccess: (result) => {
          toast({ title: `${result.extractedCount} relationship${result.extractedCount !== 1 ? "s" : ""} suggested` });
          queryClient.invalidateQueries({ queryKey: getListCandidatesQueryKey(sessionId) });
          queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(sessionId) });
          queryClient.invalidateQueries({ queryKey: getGetSessionStatsQueryKey(sessionId) });
          setFilter("pending");
        },
        onError: () => {
          toast({ title: "Failed to suggest relationships", variant: "destructive" });
        },
      }
    );
  };

  const handleReview = (candidateId: number, status: "accepted" | "rejected") => {
    updateCandidate.mutate(
      { candidateId, data: { status } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListCandidatesQueryKey(sessionId) });
          queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(sessionId) });
          queryClient.invalidateQueries({ queryKey: getGetSessionStatsQueryKey(sessionId) });
        },
      }
    );
  };

  if (sessionLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen" style={{ background: "var(--xana-bg)" }}>
        <Skeleton className="h-8 w-64" style={{ background: "var(--xana-surface)" }} />
      </div>
    );
  }
  if (!session) return <div className="p-8" style={{ color: "var(--xana-text-muted)" }}>Session not found</div>;

  const totalReviewed = (session.acceptedCount || 0) + (session.rejectedCount || 0);
  const total = session.candidateCount || 0;
  const progress = total > 0 ? (totalReviewed / total) * 100 : 0;

  /* ── Shared panel pieces ─────────────────────────────── */
  const sourcePanel = (
    <div className="flex flex-col flex-1 min-h-0">
      <div
        className="flex-none px-5 py-3 border-b text-xs font-medium uppercase tracking-wider"
        style={{
          borderColor: "var(--xana-panel-border)",
          color: "var(--xana-text-muted)",
          background: "var(--xana-surface)",
        }}
      >
        Source Material
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div
          className="p-6 md:p-8 text-base leading-relaxed whitespace-pre-wrap"
          style={{
            fontFamily: "var(--app-font-serif)",
            color: "rgba(248,250,252,0.85)",
            fontSize: "1.05rem",
          }}
        >
          {session.sourceText || (
            <span className="italic" style={{ color: "var(--xana-text-muted)" }}>
              Source text is empty or being fetched…
            </span>
          )}
        </div>
      </div>
    </div>
  );

  const queuePanel = (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Queue header */}
      <div
        className="flex-none px-4 py-3 border-b flex items-center justify-between gap-3"
        style={{
          borderColor: "var(--xana-panel-border)",
          background: "var(--xana-surface)",
        }}
      >
        <div className="text-xs font-medium uppercase tracking-wider flex items-center gap-2" style={{ color: "var(--xana-text-muted)" }}>
          Review Queue
          {relCandidates.length > 0 && (
            <span
              className="font-mono px-1.5 py-0.5 rounded text-[0.65rem]"
              style={{ background: "var(--xana-surface-elevated)" }}
            >
              {nodeCandidates.length}n · {relCandidates.length}r
            </span>
          )}
        </div>
        <div
          className="flex rounded-md p-0.5"
          style={{ background: "var(--xana-surface-elevated)" }}
        >
          {(["pending", "accepted", "rejected", "all"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className="px-2.5 py-1 text-[0.7rem] font-medium rounded-sm capitalize transition-all"
              style={{
                background: filter === f ? "var(--xana-surface)" : "transparent",
                color: filter === f ? "var(--xana-text)" : "var(--xana-text-muted)",
                boxShadow: filter === f ? "0 1px 2px rgba(0,0,0,0.3)" : "none",
              }}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Relationship suggestion banner */}
      {showSuggestBanner && (
        <div
          className="mx-4 mt-4 rounded-xl border p-4 flex items-start gap-3"
          style={{
            background: "rgba(85,214,190,0.07)",
            borderColor: "var(--xana-accent-border)",
          }}
        >
          <GitMerge className="w-5 h-5 flex-none mt-0.5" style={{ color: "var(--xana-accent)" }} />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold" style={{ color: "var(--xana-accent)" }}>
              All nodes reviewed — {acceptedNodes.length} accepted
            </p>
            <p className="text-xs mt-0.5" style={{ color: "var(--xana-text-muted)" }}>
              Ready to suggest semantic relationships between accepted nodes.
            </p>
          </div>
          <button
            className="flex-none flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
            style={{
              background: "var(--xana-accent)",
              color: "#04201a",
              opacity: suggestRelationships.isPending ? 0.7 : 1,
            }}
            disabled={suggestRelationships.isPending}
            onClick={handleSuggestRelationships}
          >
            {suggestRelationships.isPending ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {suggestRelationships.isPending ? "Thinking…" : "Suggest"}
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        <div className="p-3 md:p-4 space-y-3 pb-20 w-full min-w-0">
          {candidatesLoading ? (
            <div className="space-y-4">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-44 w-full" style={{ background: "var(--xana-surface)" }} />
              ))}
            </div>
          ) : filteredCandidates.length === 0 ? (
            <div className="text-center py-20" style={{ color: "var(--xana-text-muted)" }}>
              <p className="italic" style={{ fontFamily: "var(--app-font-serif)", fontSize: "1.1rem" }}>
                No {filter !== "all" ? filter : ""} candidates found.
              </p>
            </div>
          ) : (
            filteredCandidates.map((candidate) =>
              candidate.kind === "relationship" ? (
                <RelationshipCard
                  key={candidate.id}
                  candidate={candidate}
                  allCandidates={allCandidates}
                  onReview={handleReview}
                  isPending={updateCandidate.isPending}
                />
              ) : (
                <NodeCard
                  key={candidate.id}
                  candidate={candidate}
                  onReview={handleReview}
                  isPending={updateCandidate.isPending}
                />
              )
            )
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden" style={{ background: "var(--xana-bg)" }}>
      {/* ── Header ─────────────────────────────────────── */}
      <header
        className="flex-none h-14 border-b flex items-center justify-between px-4 md:px-6 z-10 gap-4"
        style={{
          borderColor: "var(--xana-panel-border)",
          background: "rgba(5,7,10,0.96)",
          backdropFilter: "blur(12px)",
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/sessions" style={{ color: "var(--xana-text-muted)" }}>
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <div className="min-w-0">
            <h1
              className="font-semibold text-base leading-none truncate"
              style={{ fontFamily: "var(--app-font-serif)" }}
            >
              {session.title}
            </h1>
            <div className="text-xs mt-1 flex items-center gap-2" style={{ color: "var(--xana-text-muted)" }}>
              <span className="capitalize">{session.status}</span>
              {session.status === "ready" && <span>· {total} candidates</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-none">
          {/* Progress — desktop only */}
          {total > 0 && (
            <div className="hidden md:flex items-center gap-2 w-48">
              <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: "var(--xana-surface-elevated)" }}>
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${progress}%`, background: "var(--xana-accent)" }}
                />
              </div>
              <span className="text-xs font-mono whitespace-nowrap" style={{ color: "var(--xana-text-muted)" }}>
                {totalReviewed}/{total}
              </span>
            </div>
          )}

          {session.status === "pending" || session.status === "failed" ? (
            <button
              onClick={handleExtract}
              disabled={extractCandidates.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
              style={{ background: "var(--xana-accent)", color: "#04201a" }}
            >
              <BrainCircuit className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Extract Knowledge</span>
              <span className="sm:hidden">Extract</span>
            </button>
          ) : session.status === "extracting" ? (
            <button
              disabled
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border"
              style={{ borderColor: "var(--xana-panel-border)", color: "var(--xana-text-muted)" }}
            >
              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Extracting…
            </button>
          ) : null}

          <Link href={`/sessions/${sessionId}/substrate`}>
            <button
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors"
              style={{
                borderColor: "var(--xana-accent-border)",
                color: "var(--xana-accent)",
                background: "var(--xana-accent-soft)",
              }}
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Substrate</span>
            </button>
          </Link>
        </div>
      </header>

      {/* ── Mobile tab bar ──────────────────────────────── */}
      <div
        className="md:hidden flex-none flex border-b"
        style={{ borderColor: "var(--xana-panel-border)", background: "var(--xana-surface)" }}
      >
        {(["source", "queue"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setMobileTab(tab)}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-medium transition-colors capitalize"
            style={{
              color: mobileTab === tab ? "var(--xana-accent)" : "var(--xana-text-muted)",
              borderBottom: mobileTab === tab ? "2px solid var(--xana-accent)" : "2px solid transparent",
            }}
          >
            {tab === "source" ? <FileText className="w-3.5 h-3.5" /> : <ListChecks className="w-3.5 h-3.5" />}
            {tab === "source" ? "Source" : "Queue"}
            {tab === "queue" && allCandidates.filter(c => c.status === "pending").length > 0 && (
              <span
                className="text-[0.6rem] font-mono px-1 py-0.5 rounded"
                style={{ background: "var(--xana-accent-soft)", color: "var(--xana-accent)" }}
              >
                {allCandidates.filter(c => c.status === "pending").length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Desktop split / Mobile single panel ────────── */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Desktop: both panels side-by-side */}
        <div className="hidden md:flex flex-1 min-h-0 overflow-hidden">
          <div
            className="w-1/2 border-r flex flex-col min-h-0"
            style={{ borderColor: "var(--xana-panel-border)", background: "rgba(10,14,20,0.6)" }}
          >
            {sourcePanel}
          </div>
          <div className="w-1/2 flex flex-col min-h-0" style={{ background: "rgba(8,12,18,0.7)" }}>
            {queuePanel}
          </div>
        </div>

        {/* Mobile: single active tab */}
        <div className="md:hidden flex-1 min-h-0 flex flex-col">
          {mobileTab === "source" ? (
            <div className="flex-1 min-h-0 flex flex-col" style={{ background: "rgba(10,14,20,0.6)" }}>
              {sourcePanel}
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col" style={{ background: "rgba(8,12,18,0.7)" }}>
              {queuePanel}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
