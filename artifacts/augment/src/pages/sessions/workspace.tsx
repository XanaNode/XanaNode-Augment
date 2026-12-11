import {IdentityReview} from "@/components/identity-review";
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
  ChevronRight,
  GitMerge,
  ArrowRight,
  Sparkles,
  FileText,
  ListChecks,
  Loader2,
  Globe,
  Github,
  FileSearch,
  Cpu,
  Layers,
  LayoutList,
  Maximize2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getNodeColor } from "@/lib/node-colors";
import { useState, useEffect, useRef } from "react";
import { useToast } from "@/hooks/use-toast";
import type { Candidate, Session } from "@workspace/api-client-react";

type SourceType = Session["sourceType"];

function getExtractionSteps(sourceType?: SourceType) {
  const steps: { icon: React.ReactNode; label: string; detail: string }[] = [];
  if (sourceType === "url") {
    steps.push({ icon: <Globe className="w-4 h-4" />, label: "Fetching web page", detail: "Retrieving and cleaning HTML content" });
  } else if (sourceType === "github") {
    steps.push({ icon: <Github className="w-4 h-4" />, label: "Walking repository tree", detail: "Reading source files, docs, and configs" });
  } else if (sourceType === "pdf") {
    steps.push({ icon: <FileSearch className="w-4 h-4" />, label: "Parsing PDF document", detail: "Extracting text from pages" });
  } else if (sourceType === "epub") {
    steps.push({ icon: <FileSearch className="w-4 h-4" />, label: "Parsing EPUB ebook", detail: "Extracting text from reading-order chapters" });
  } else if (sourceType === "docx") {
    steps.push({ icon: <FileSearch className="w-4 h-4" />, label: "Parsing Word document", detail: "Extracting text from paragraphs" });
  }
  steps.push({ icon: <Cpu className="w-4 h-4" />, label: "Running extraction", detail: "Identifying nodes and relationships" });
  steps.push({ icon: <Layers className="w-4 h-4" />, label: "Saving candidates", detail: "Writing results to your review queue" });
  return steps;
}

function ExtractionProgress({ sourceType }: { sourceType?: SourceType }) {
  const steps = getExtractionSteps(sourceType);
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const durations = [3000, 9000, 1500];
    let i = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const advance = () => {
      i++;
      if (i < steps.length) {
        setActiveStep(i);
        timers.push(setTimeout(advance, durations[i] ?? 4000));
      }
    };
    timers.push(setTimeout(advance, durations[0]));
    return () => timers.forEach(clearTimeout);
  }, [steps.length]);

  return (
    <div className="flex flex-col items-center justify-center py-16 px-8 space-y-8 animate-in fade-in duration-500">
      <div
        className="w-12 h-12 rounded-2xl flex items-center justify-center"
        style={{ background: "var(--xana-accent-soft)", border: "1px solid var(--xana-accent-border)" }}
      >
        <Loader2 className="w-6 h-6 animate-spin" style={{ color: "var(--xana-accent)" }} />
      </div>

      <div className="w-full max-w-xs space-y-3">
        {steps.map((step, i) => {
          const done = i < activeStep;
          const active = i === activeStep;
          return (
            <div key={i} className="flex items-start gap-3">
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center flex-none mt-0.5 transition-all duration-500"
                style={{
                  background: done
                    ? "var(--xana-accent)"
                    : active
                    ? "rgba(85,214,190,0.12)"
                    : "var(--xana-surface-elevated)",
                  border: active ? "1px solid var(--xana-accent-border)" : "1px solid transparent",
                  color: done ? "#04201a" : active ? "var(--xana-accent)" : "var(--xana-text-muted)",
                  opacity: i > activeStep ? 0.35 : 1,
                }}
              >
                {done ? <Check className="w-3.5 h-3.5" /> : active ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : step.icon}
              </div>
              <div style={{ opacity: i > activeStep ? 0.35 : 1, transition: "opacity 0.4s" }}>
                <p
                  className="text-sm font-medium leading-none mb-0.5"
                  style={{ color: active ? "var(--xana-text)" : done ? "var(--xana-accent)" : "var(--xana-text-muted)" }}
                >
                  {step.label}
                </p>
                {active && (
                  <p className="text-xs" style={{ color: "var(--xana-text-muted)" }}>
                    {step.detail}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Indeterminate progress bar */}
      <div className="w-full max-w-xs h-1 rounded-full overflow-hidden" style={{ background: "var(--xana-surface-elevated)" }}>
        <div
          className="h-full rounded-full transition-all duration-1000"
          style={{
            width: `${Math.min(95, ((activeStep + 0.6) / steps.length) * 100)}%`,
            background: "var(--xana-accent)",
          }}
        />
      </div>
    </div>
  );
}

const NODE_TYPES = [
  "concept", "person", "place", "organization", "event",
  "technology", "publication", "media", "community", "project",
  "claim", "question", "source", "observation", "hypothesis",
];

function TypePicker({
  nodeType,
  candidateId,
  onTypeChange,
  isPending,
}: {
  nodeType: string | null | undefined;
  candidateId: number;
  onTypeChange: (id: number, type: string) => void;
  isPending: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});
  const btnRef = useRef<HTMLButtonElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const current = nodeType ?? "concept";

  const openDropdown = () => {
    if (!btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    const dropH = Math.min(260, NODE_TYPES.length * 32);
    const top = spaceBelow >= dropH ? r.bottom + 4 : r.top - dropH - 4;
    setDropdownStyle({ position: "fixed", top, left: r.left, minWidth: 160, zIndex: 9999 });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (
        btnRef.current && btnRef.current.contains(e.target as Node)
      ) return;
      if (
        dropRef.current && dropRef.current.contains(e.target as Node)
      ) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        className={`text-xs font-mono font-medium px-2 py-0.5 rounded-md border flex items-center gap-1 transition-opacity flex-none ${getNodeColor(current)}`}
        onClick={open ? () => setOpen(false) : openDropdown}
        disabled={isPending}
        title="Change node type"
      >
        {current}
        <ChevronRight className="w-3 h-3 rotate-90 opacity-60" />
      </button>
      {open && (
        <div
          ref={dropRef}
          className="rounded-xl border overflow-y-auto shadow-2xl"
          style={{
            ...dropdownStyle,
            background: "var(--xana-surface)",
            borderColor: "var(--xana-panel-border)",
            maxHeight: "260px",
          }}
        >
          {NODE_TYPES.map((type) => (
            <button
              key={type}
              className="w-full text-left px-3 py-1.5 text-xs font-mono flex items-center gap-2 transition-colors hover:bg-white/5"
              style={{ color: type === current ? "var(--xana-accent)" : "var(--xana-text)" }}
              onClick={() => {
                onTypeChange(candidateId, type);
                setOpen(false);
              }}
            >
              <span
                className="inline-block w-2 h-2 rounded-full flex-none"
                style={{ background: type === current ? "var(--xana-accent)" : "var(--xana-text-muted)" }}
              />
              {type}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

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

function evidenceSummary(candidate: Candidate) {
  const evidence = candidate.evidence as
    | {
        schemaVersion?: string;
        extractor?: string;
        sourceOffsets?: { start?: number; end?: number; sentenceIndex?: number };
        needsReview?: boolean;
        reviewReason?: string;
      }
    | null
    | undefined;
  if (!evidence) return null;
  const offsets = evidence.sourceOffsets;
  const parts = [
    evidence.schemaVersion || evidence.extractor || "schema evidence",
    offsets?.sentenceIndex != null ? `sentence ${offsets.sentenceIndex + 1}` : "",
    offsets?.start != null && offsets?.end != null ? `chars ${offsets.start}-${offsets.end}` : "",
    evidence.needsReview && evidence.reviewReason ? evidence.reviewReason : "",
  ].filter(Boolean);
  return parts.join(" | ");
}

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
      className="border-t flex items-center justify-between px-4 py-2.5 rounded-b-xl"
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
  const evidence = evidenceSummary(candidate);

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
        {evidence && (
          <p className="mt-3 text-[11px] font-mono break-words" style={{ color: "var(--xana-text-muted)" }}>
            {evidence}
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
  onTypeChange,
  isPending,
}: {
  candidate: Candidate;
  onReview: (id: number, status: "accepted" | "rejected") => void;
  onTypeChange: (id: number, type: string) => void;
  isPending: boolean;
}) {
  const evidence = evidenceSummary(candidate);
  return (
    <div
      className="w-full min-w-0 rounded-xl border transition-all duration-200"
      style={{
        background: "var(--xana-surface)",
        borderColor: "var(--xana-panel-border)",
      }}
    >
      <div className="p-4 min-w-0">
        <div className="flex items-start justify-between gap-2 mb-3">
          <TypePicker
            nodeType={candidate.nodeType}
            candidateId={candidate.id}
            onTypeChange={onTypeChange}
            isPending={isPending}
          />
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

        {evidence && (
          <p className="mt-3 text-[11px] font-mono break-words" style={{ color: "var(--xana-text-muted)" }}>
            {evidence}
          </p>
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
  const [mobileTab, setMobileTab] = useState<"source" | "queue">("queue");
  const [focusMode, setFocusMode] = useState(false);
  const [focusIdx, setFocusIdx] = useState(0);

  const { data: session, isLoading: sessionLoading } = useGetSession(sessionId, {
    query: { enabled: !!sessionId, queryKey: getGetSessionQueryKey(sessionId) },
  });
  const { data: candidates, isLoading: candidatesLoading } = useListCandidates(sessionId, {
    query: { enabled: !!sessionId, queryKey: getListCandidatesQueryKey(sessionId) },
  });
  const extractCandidates = useExtractCandidates();
  const updateCandidate = useUpdateCandidate();
  const suggestRelationships = useSuggestRelationships();

  const allCandidates = (candidates ?? []).filter(c => (c.evidence as {extractor?:string} | undefined)?.extractor !== "cross-source-identity-v1");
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

  const handleTypeChange = (candidateId: number, nodeType: string) => {
    updateCandidate.mutate(
      { candidateId, data: { nodeType } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListCandidatesQueryKey(sessionId) });
        },
      }
    );
  };

  if (sessionLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4" style={{ background: "var(--xana-bg)" }}>
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: "var(--xana-accent)" }} />
        <p className="text-sm" style={{ color: "var(--xana-text-muted)" }}>Loading workspace…</p>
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
        <div className="flex items-center gap-2">
          <div
            className="flex rounded-md p-0.5"
            style={{ background: "var(--xana-surface-elevated)" }}
          >
            {(["pending", "accepted", "rejected", "all"] as const).map((f) => (
              <button
                key={f}
                onClick={() => { setFilter(f); setFocusIdx(0); }}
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
          <button
            onClick={() => { setFocusMode((v) => !v); setFocusIdx(0); }}
            className="p-1.5 rounded-md transition-all"
            title={focusMode ? "Switch to list view" : "Focus one card at a time"}
            style={{
              background: focusMode ? "var(--xana-accent-soft)" : "transparent",
              color: focusMode ? "var(--xana-accent)" : "var(--xana-text-muted)",
              border: `1px solid ${focusMode ? "var(--xana-accent-border)" : "transparent"}`,
            }}
          >
            {focusMode ? <LayoutList className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <IdentityReview sessionId={sessionId} revision={session.updatedAt || ""} />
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
        {candidatesLoading || session.status === "extracting" ? (
          <div className="p-3 md:p-4">
            <ExtractionProgress sourceType={session.sourceType} />
          </div>
        ) : filteredCandidates.length === 0 ? (
          <div className="text-center py-20" style={{ color: "var(--xana-text-muted)" }}>
            <p className="italic" style={{ fontFamily: "var(--app-font-serif)", fontSize: "1.1rem" }}>
              No {filter !== "all" ? filter : ""} candidates found.
            </p>
          </div>
        ) : focusMode ? (
          /* ── Focus mode: one card at a time ── */
          (() => {
            const safeIdx = Math.min(focusIdx, filteredCandidates.length - 1);
            const card = filteredCandidates[safeIdx];
            return (
              <div className="flex flex-col h-full">
                {/* nav bar */}
                <div
                  className="flex-none flex items-center justify-between px-4 py-2 border-b"
                  style={{ borderColor: "var(--xana-panel-border)" }}
                >
                  <button
                    disabled={safeIdx === 0}
                    onClick={() => setFocusIdx((i) => Math.max(0, i - 1))}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs transition-all disabled:opacity-30"
                    style={{ color: "var(--xana-text-muted)", background: "transparent" }}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Prev
                  </button>
                  <span className="text-xs font-mono" style={{ color: "var(--xana-text-muted)" }}>
                    {safeIdx + 1} / {filteredCandidates.length}
                  </span>
                  <button
                    disabled={safeIdx >= filteredCandidates.length - 1}
                    onClick={() => setFocusIdx((i) => Math.min(filteredCandidates.length - 1, i + 1))}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs transition-all disabled:opacity-30"
                    style={{ color: "var(--xana-text-muted)", background: "transparent" }}
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                {/* card */}
                <div className="flex-1 p-4">
                  {card && (card.kind === "relationship" ? (
                    <RelationshipCard
                      candidate={card}
                      allCandidates={allCandidates}
                      onReview={handleReview}
                      isPending={updateCandidate.isPending}
                    />
                  ) : (
                    <NodeCard
                      candidate={card}
                      onReview={handleReview}
                      onTypeChange={handleTypeChange}
                      isPending={updateCandidate.isPending}
                    />
                  ))}
                </div>
              </div>
            );
          })()
        ) : (
          /* ── List mode ── */
          <div className="p-3 md:p-4 space-y-3 pb-20 w-full min-w-0">
            {filteredCandidates.map((candidate) =>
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
                  onTypeChange={handleTypeChange}
                  isPending={updateCandidate.isPending}
                />
              )
            )}
          </div>
        )}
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
