import { useListSessions, useDeleteSession, getListSessionsQueryKey } from "@workspace/api-client-react";
import { Link } from "wouter";
import { FileText, Plus, Search, Trash2, ArrowRight, BookOpen } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

export default function SessionsList() {
  const { data: sessions, isLoading } = useListSessions();
  const deleteSession = useDeleteSession();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState("");

  const filteredSessions = sessions?.filter(s => 
    s.title.toLowerCase().includes(search.toLowerCase())
  );

  const handleDelete = async (e: React.MouseEvent, id: number) => {
    e.preventDefault();
    if (!confirm("Are you sure you want to delete this session?")) return;
    
    deleteSession.mutate({ id }, {
      onSuccess: () => {
        toast({ title: "Session deleted" });
        queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
      }
    });
  };

  return (
    <div className="p-8 max-w-5xl mx-auto w-full space-y-8 animate-in fade-in duration-500">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-4xl font-serif font-medium text-foreground tracking-tight">Reading Table</h1>
          <p className="text-muted-foreground mt-2 font-sans">Your document analysis sessions.</p>
        </div>
        <Link href="/sessions/new" className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2 gap-2 shadow-sm">
          <Plus className="w-4 h-4" />
          New Session
        </Link>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input 
          placeholder="Search sessions..." 
          className="pl-10 max-w-md bg-card"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}
        </div>
      ) : filteredSessions?.length === 0 ? (
        <div className="text-center py-20 border rounded-lg bg-card/50 border-dashed">
          <BookOpen className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
          <h3 className="text-lg font-serif font-medium text-foreground">No sessions found</h3>
          <p className="text-muted-foreground max-w-sm mx-auto mt-2">
            Start a new session by pasting text or a URL to extract structured knowledge.
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredSessions?.map(session => (
            <Link key={session.id} href={`/sessions/${session.id}`} className="block group">
              <Card className="transition-all duration-200 group-hover:border-primary/30 group-hover:shadow-md">
                <CardContent className="p-5 flex items-center justify-between">
                  <div className="space-y-1.5">
                    <h3 className="font-medium font-serif text-xl group-hover:text-primary transition-colors flex items-center gap-2">
                      {session.title}
                      {session.status === 'ready' && <Badge variant="secondary" className="bg-emerald-100 text-emerald-800 border-emerald-200 ml-2">Ready</Badge>}
                      {session.status === 'extracting' && <Badge variant="secondary" className="bg-blue-100 text-blue-800 border-blue-200 ml-2 animate-pulse">Extracting...</Badge>}
                      {session.status === 'pending' && <Badge variant="secondary" className="ml-2">Pending</Badge>}
                      {session.status === 'failed' && <Badge variant="destructive" className="ml-2">Failed</Badge>}
                    </h3>
                    <div className="flex items-center gap-4 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <FileText className="w-3 h-3" />
                        {session.sourceType}
                      </span>
                      <span>Created {new Date(session.createdAt).toLocaleDateString()}</span>
                      <span className="text-primary font-medium">{session.acceptedCount} accepted</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      className="text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={(e) => handleDelete(e, session.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                    <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
