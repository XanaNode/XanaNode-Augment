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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { getNodeColor } from "@/lib/node-colors";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import type { Candidate } from "@workspace/api-client-react";

const RELATIONSHIP_COLORS: Record<string, string> = {
  influences:    "bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300",
  contradicts:   "bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-300",
  supports:      "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300",
  cites:         "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  defines:       "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  explains:      "bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300",
  questions:     "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300",
  authored:      "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300",
  mentions:      "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  related_to:    "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
  responds_to:   "bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300",
  extends:       "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300",
  parallel_to:   "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300",
};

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

  const relColor =
    RELATIONSHIP_COLORS[candidate.relationshipType ?? ""] ??
    "bg-gray-100 text-gray-700";

  return (
    <div className="group relative bg-card border border-border shadow-sm rounded-lg overflow-hidden transition-all hover:shadow-md hover:border-primary/20">
      <div className="p-5">
        <div className="flex items-start justify-between mb-3">
          <Badge className={`font-mono text-xs font-medium shadow-none ${relColor}`}>
            {candidate.relationshipType ?? "relationship"}
          </Badge>
          <div className="text-xs text-muted-foreground font-mono" title="Confidence">
            {(candidate.confidence * 100).toFixed(0)}%
          </div>
        </div>

        {/* From → To nodes */}
        {(fromNode || toNode) && (
          <div className="flex items-center gap-2 mb-3 text-sm">
            {fromNode && (
              <span className="font-medium text-foreground/90 truncate max-w-[35%]" title={fromNode.title}>
                {fromNode.title}
              </span>
            )}
            <ArrowRight className="w-3.5 h-3.5 text-muted-foreground flex-none" />
            {toNode && (
              <span className="font-medium text-foreground/90 truncate max-w-[35%]" title={toNode.title}>
                {toNode.title}
              </span>
            )}
          </div>
        )}

        <h3 className="font-serif text-base font-medium text-foreground mb-2 leading-tight">
          {candidate.title}
        </h3>

        {candidate.summary && (
          <p className="text-sm text-foreground/75 leading-relaxed">
            {candidate.summary}
          </p>
        )}
      </div>

      <div className="bg-muted/30 border-t border-border/50 p-2 flex items-center justify-between">
        <div className="text-xs text-muted-foreground px-3">
          {candidate.status !== "pending" && (
            <span className="capitalize font-medium">{candidate.status}</span>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={candidate.status === "rejected" ? "default" : "ghost"}
            className={
              candidate.status === "rejected"
                ? "bg-destructive hover:bg-destructive/90"
                : "text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            }
            disabled={isPending}
            onClick={() => onReview(candidate.id, "rejected")}
          >
            <X className="w-4 h-4 mr-1" /> Reject
          </Button>
          <Button
            size="sm"
            variant={candidate.status === "accepted" ? "default" : "ghost"}
            className={
              candidate.status === "accepted"
                ? "bg-primary hover:bg-primary/90"
                : "text-muted-foreground hover:text-primary hover:bg-primary/10"
            }
            disabled={isPending}
            onClick={() => onReview(candidate.id, "accepted")}
          >
            <Check className="w-4 h-4 mr-1" /> Accept
          </Button>
        </div>
      </div>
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
    <div className="group relative bg-card border border-border shadow-sm rounded-lg overflow-hidden transition-all hover:shadow-md hover:border-primary/20">
      <div className="p-5">
        <div className="flex items-start justify-between mb-3">
          <Badge
            className={`font-mono text-xs font-medium shadow-none ${getNodeColor(candidate.nodeType)}`}
          >
            {candidate.nodeType ?? candidate.kind}
          </Badge>
          <div className="text-xs text-muted-foreground font-mono" title="Confidence Score">
            {(candidate.confidence * 100).toFixed(0)}%
          </div>
        </div>

        <h3 className="font-serif text-xl font-medium text-foreground mb-2 leading-tight">
          {candidate.title}
        </h3>

        {candidate.summary && (
          <p className="text-sm text-foreground/80 leading-relaxed mb-4">
            {candidate.summary}
          </p>
        )}

        {candidate.sourceFragment && (
          <blockquote className="border-l-2 border-primary/30 pl-4 py-1 my-4 text-sm font-serif italic text-muted-foreground bg-muted/30 rounded-r-md">
            "{candidate.sourceFragment}"
          </blockquote>
        )}
      </div>

      <div className="bg-muted/30 border-t border-border/50 p-2 flex items-center justify-between">
        <div className="text-xs text-muted-foreground px-3">
          {candidate.status !== "pending" && (
            <span className="capitalize font-medium">{candidate.status}</span>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={candidate.status === "rejected" ? "default" : "ghost"}
            className={
              candidate.status === "rejected"
                ? "bg-destructive hover:bg-destructive/90"
                : "text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            }
            disabled={isPending}
            onClick={() => onReview(candidate.id, "rejected")}
          >
            <X className="w-4 h-4 mr-1" /> Reject
          </Button>
          <Button
            size="sm"
            variant={candidate.status === "accepted" ? "default" : "ghost"}
            className={
              candidate.status === "accepted"
                ? "bg-primary hover:bg-primary/90"
                : "text-muted-foreground hover:text-primary hover:bg-primary/10"
            }
            disabled={isPending}
            onClick={() => onReview(candidate.id, "accepted")}
          >
            <Check className="w-4 h-4 mr-1" /> Accept
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function SessionWorkspace() {
  const { id } = useParams();
  const sessionId = Number(id);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<"pending" | "accepted" | "rejected" | "all">("pending");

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
      <div className="p-8 flex items-center justify-center min-h-screen">
        <Skeleton className="h-8 w-64" />
      </div>
    );
  }
  if (!session) return <div>Session not found</div>;

  const totalReviewed = (session.acceptedCount || 0) + (session.rejectedCount || 0);
  const total = session.candidateCount || 0;
  const progress = total > 0 ? (totalReviewed / total) * 100 : 0;

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background">
      {/* Header */}
      <header className="flex-none h-16 border-b border-border bg-card/50 flex items-center justify-between px-6 z-10">
        <div className="flex items-center gap-4">
          <Link href="/sessions" className="text-muted-foreground hover:text-foreground">
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="font-serif font-medium text-lg leading-none">{session.title}</h1>
            <div className="text-xs text-muted-foreground mt-1 flex items-center gap-2">
              <span className="capitalize">{session.status}</span>
              {session.status === "ready" && <span>• {total} candidates</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="hidden md:flex items-center gap-3 w-64">
            <Progress value={progress} className="h-2" />
            <span className="text-xs text-muted-foreground whitespace-nowrap font-mono">
              {totalReviewed} / {total}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {session.status === "pending" || session.status === "failed" ? (
              <Button
                onClick={handleExtract}
                disabled={extractCandidates.isPending}
                className="gap-2"
                size="sm"
              >
                <BrainCircuit className="w-4 h-4" />
                Extract Knowledge
              </Button>
            ) : session.status === "extracting" ? (
              <Button disabled variant="outline" size="sm" className="gap-2">
                <RefreshCw className="w-4 h-4 animate-spin" />
                Extracting...
              </Button>
            ) : null}

            <Link href={`/sessions/${sessionId}/substrate`}>
              <Button
                variant="secondary"
                size="sm"
                className="gap-2 border-primary/20 text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
              >
                <Download className="w-4 h-4" />
                Substrate
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Split Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Source Document */}
        <div className="w-1/2 border-r border-border bg-[#FDFDF9] flex flex-col">
          <div className="p-4 border-b border-border/50 bg-card/50 text-sm font-medium text-muted-foreground font-serif">
            Source Material
          </div>
          <ScrollArea className="flex-1 p-8">
            <div className="max-w-2xl mx-auto font-serif text-[1.1rem] leading-relaxed text-foreground/90 whitespace-pre-wrap">
              {session.sourceText || (
                <span className="italic text-muted-foreground">
                  Source text is empty or being fetched…
                </span>
              )}
            </div>
          </ScrollArea>
        </div>

        {/* Right: Review Queue */}
        <div className="w-1/2 flex flex-col bg-muted/20">
          <div className="p-4 border-b border-border/50 bg-card/50 flex items-center justify-between">
            <div className="text-sm font-medium text-muted-foreground font-serif flex items-center gap-2">
              Review Queue
              {relCandidates.length > 0 && (
                <span className="text-xs bg-muted rounded px-1.5 py-0.5 font-mono">
                  {nodeCandidates.length} nodes · {relCandidates.length} rels
                </span>
              )}
            </div>
            <div className="flex bg-muted rounded-md p-1">
              {(["pending", "accepted", "rejected", "all"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-3 py-1 text-xs font-medium rounded-sm capitalize transition-colors ${
                    filter === f
                      ? "bg-card shadow-sm text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {/* Suggest relationships banner */}
          {showSuggestBanner && (
            <div className="mx-4 mt-4 rounded-lg border border-violet-200 bg-violet-50 dark:border-violet-800 dark:bg-violet-950/30 p-4 flex items-start gap-3">
              <GitMerge className="w-5 h-5 text-violet-600 dark:text-violet-400 flex-none mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-violet-900 dark:text-violet-200">
                  All nodes reviewed — {acceptedNodes.length} accepted
                </p>
                <p className="text-xs text-violet-700 dark:text-violet-400 mt-0.5">
                  Ready to suggest semantic relationships between your accepted nodes.
                </p>
              </div>
              <Button
                size="sm"
                className="flex-none gap-1.5 bg-violet-700 hover:bg-violet-800 text-white"
                disabled={suggestRelationships.isPending}
                onClick={handleSuggestRelationships}
              >
                {suggestRelationships.isPending ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {suggestRelationships.isPending ? "Thinking…" : "Suggest Relationships"}
              </Button>
            </div>
          )}

          <ScrollArea className="flex-1 p-6">
            <div className="max-w-xl mx-auto space-y-4 pb-20">
              {candidatesLoading ? (
                <div className="space-y-4">
                  {[...Array(3)].map((_, i) => (
                    <Skeleton key={i} className="h-48 w-full" />
                  ))}
                </div>
              ) : filteredCandidates.length === 0 ? (
                <div className="text-center py-20">
                  <p className="text-muted-foreground font-serif italic text-lg">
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
          </ScrollArea>
        </div>
      </div>
    </div>
  );
}
