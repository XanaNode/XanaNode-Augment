import { useGetSession, useListCandidates, useExtractCandidates, useUpdateCandidate, getListCandidatesQueryKey, getGetSessionQueryKey, getGetSessionStatsQueryKey } from "@workspace/api-client-react";
import { Link, useParams } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Check, X, BrainCircuit, Download, RefreshCw, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { nodeColors, getNodeColor } from "@/lib/node-colors";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";

export default function SessionWorkspace() {
  const { id } = useParams();
  const sessionId = Number(id);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<'pending'|'accepted'|'rejected'|'all'>('pending');

  const { data: session, isLoading: sessionLoading } = useGetSession(sessionId, { query: { enabled: !!sessionId, queryKey: getGetSessionQueryKey(sessionId) } });
  const { data: candidates, isLoading: candidatesLoading } = useListCandidates(sessionId, { query: { enabled: !!sessionId, queryKey: getListCandidatesQueryKey(sessionId) } });
  const extractCandidates = useExtractCandidates();
  const updateCandidate = useUpdateCandidate();

  const filteredCandidates = candidates?.filter(c => filter === 'all' ? true : c.status === filter);
  
  const handleExtract = () => {
    extractCandidates.mutate({ id: sessionId }, {
      onSuccess: () => {
        toast({ title: "Extraction started" });
        queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(sessionId) });
        queryClient.invalidateQueries({ queryKey: getListCandidatesQueryKey(sessionId) });
      }
    });
  };

  const handleReview = (candidateId: number, status: 'accepted'|'rejected') => {
    updateCandidate.mutate({ candidateId, data: { status } }, {
      onSuccess: () => {
        // Optimistic update would be better, but invalidation works
        queryClient.invalidateQueries({ queryKey: getListCandidatesQueryKey(sessionId) });
        queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(sessionId) });
        queryClient.invalidateQueries({ queryKey: getGetSessionStatsQueryKey(sessionId) });
      }
    });
  };

  if (sessionLoading) {
    return <div className="p-8 flex items-center justify-center min-h-screen"><Skeleton className="h-8 w-64" /></div>;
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
              {session.status === 'ready' && <span>• {total} candidates</span>}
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
            {session.status === 'pending' || session.status === 'failed' ? (
              <Button onClick={handleExtract} disabled={extractCandidates.isPending} className="gap-2" size="sm">
                <BrainCircuit className="w-4 h-4" />
                Extract Knowledge
              </Button>
            ) : session.status === 'extracting' ? (
              <Button disabled variant="outline" size="sm" className="gap-2">
                <RefreshCw className="w-4 h-4 animate-spin" />
                Extracting...
              </Button>
            ) : null}
            
            <Link href={`/sessions/${sessionId}/substrate`}>
              <Button variant="secondary" size="sm" className="gap-2 border-primary/20 text-primary hover:bg-primary hover:text-primary-foreground transition-colors">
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
              {session.sourceText || <span className="italic text-muted-foreground">Source text is empty or being fetched...</span>}
            </div>
          </ScrollArea>
        </div>

        {/* Right: Review Queue */}
        <div className="w-1/2 flex flex-col bg-muted/20">
          <div className="p-4 border-b border-border/50 bg-card/50 flex items-center justify-between">
            <div className="text-sm font-medium text-muted-foreground font-serif">Review Queue</div>
            <div className="flex bg-muted rounded-md p-1">
              {(['pending', 'accepted', 'rejected', 'all'] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-3 py-1 text-xs font-medium rounded-sm capitalize transition-colors ${
                    filter === f ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <ScrollArea className="flex-1 p-6">
            <div className="max-w-xl mx-auto space-y-4 pb-20">
              {candidatesLoading ? (
                <div className="space-y-4">
                  {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-48 w-full" />)}
                </div>
              ) : filteredCandidates?.length === 0 ? (
                <div className="text-center py-20">
                  <p className="text-muted-foreground font-serif italic text-lg">No {filter !== 'all' ? filter : ''} candidates found.</p>
                </div>
              ) : (
                filteredCandidates?.map(candidate => (
                  <div key={candidate.id} className="group relative bg-card border border-border shadow-sm rounded-lg overflow-hidden transition-all hover:shadow-md hover:border-primary/20">
                    <div className="p-5">
                      <div className="flex items-start justify-between mb-3">
                        <Badge className={`font-mono text-xs font-medium shadow-none ${getNodeColor(candidate.nodeType)}`}>
                          {candidate.nodeType || candidate.kind}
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
                        {candidate.status !== 'pending' && <span className="capitalize font-medium">{candidate.status}</span>}
                      </div>
                      <div className="flex gap-2">
                        <Button 
                          size="sm" 
                          variant={candidate.status === 'rejected' ? 'default' : 'ghost'} 
                          className={candidate.status === 'rejected' ? 'bg-destructive hover:bg-destructive/90' : 'text-muted-foreground hover:text-destructive hover:bg-destructive/10'}
                          onClick={() => handleReview(candidate.id, 'rejected')}
                        >
                          <X className="w-4 h-4 mr-1" /> Reject
                        </Button>
                        <Button 
                          size="sm" 
                          variant={candidate.status === 'accepted' ? 'default' : 'ghost'}
                          className={candidate.status === 'accepted' ? 'bg-primary hover:bg-primary/90' : 'text-muted-foreground hover:text-primary hover:bg-primary/10'}
                          onClick={() => handleReview(candidate.id, 'accepted')}
                        >
                          <Check className="w-4 h-4 mr-1" /> Accept
                        </Button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
        </div>
      </div>
    </div>
  );
}
