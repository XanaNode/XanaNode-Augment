import { useGetOverviewStats } from "@workspace/api-client-react";
import { Link } from "wouter";
import { FileText, LayoutDashboard, Brain, CheckCircle2, XCircle, ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";

export default function Dashboard() {
  const { data: stats, isLoading } = useGetOverviewStats();

  if (isLoading) {
    return (
      <div className="p-8 max-w-5xl mx-auto w-full space-y-8">
        <div>
          <Skeleton className="h-10 w-48 mb-2" />
          <Skeleton className="h-5 w-96" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-32" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-5xl mx-auto w-full space-y-10 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-serif font-medium text-foreground tracking-tight">Workbench</h1>
          <p className="text-muted-foreground mt-2 font-sans">An overview of your knowledge extraction efforts.</p>
        </div>
        <Link href="/sessions/new" className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2 gap-2 shadow-sm">
          <FileText className="w-4 h-4" />
          New Session
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="bg-card shadow-sm border-border/50">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Sessions</CardTitle>
            <LayoutDashboard className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-serif">{stats?.totalSessions || 0}</div>
          </CardContent>
        </Card>
        <Card className="bg-card shadow-sm border-border/50">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Candidates</CardTitle>
            <Brain className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-serif">{stats?.totalCandidates || 0}</div>
          </CardContent>
        </Card>
        <Card className="bg-card shadow-sm border-border/50">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Accepted Nodes</CardTitle>
            <CheckCircle2 className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-serif text-primary">{stats?.totalAccepted || 0}</div>
          </CardContent>
        </Card>
        <Card className="bg-card shadow-sm border-border/50">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Rejected Nodes</CardTitle>
            <XCircle className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-serif">{stats?.totalRejected || 0}</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        <div className="md:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-serif font-medium">Recent Sessions</h2>
            <Link href="/sessions" className="text-sm text-primary hover:underline flex items-center gap-1">
              View all <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="space-y-3">
            {stats?.recentSessions?.length === 0 ? (
              <div className="p-8 text-center border rounded-lg bg-card/50 border-dashed">
                <p className="text-muted-foreground">No sessions yet. Time to read something new.</p>
              </div>
            ) : (
              stats?.recentSessions?.map(session => (
                <Link key={session.id} href={`/sessions/${session.id}`} className="block group">
                  <Card className="transition-all duration-200 group-hover:border-primary/30 group-hover:shadow-md">
                    <CardContent className="p-4 flex items-center justify-between">
                      <div>
                        <h3 className="font-medium font-serif text-lg group-hover:text-primary transition-colors">{session.title}</h3>
                        <div className="flex items-center gap-3 mt-1 text-sm text-muted-foreground">
                          <span>{new Date(session.createdAt).toLocaleDateString()}</span>
                          <Badge variant="outline" className="font-mono text-xs">{session.status}</Badge>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 text-sm">
                        <div className="text-right">
                          <div className="text-primary font-medium">{session.acceptedCount} accepted</div>
                          <div className="text-muted-foreground">{session.candidateCount} candidates</div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))
            )}
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="text-xl font-serif font-medium">Top Node Types</h2>
          <Card className="bg-card shadow-sm">
            <CardContent className="p-0">
              <div className="divide-y divide-border">
                {stats?.topNodeTypes?.length === 0 ? (
                  <div className="p-4 text-center text-sm text-muted-foreground">No nodes extracted yet.</div>
                ) : (
                  stats?.topNodeTypes?.map(type => (
                    <div key={type.type} className="flex justify-between items-center p-4">
                      <span className="font-mono text-sm capitalize">{type.type.replace('_', ' ')}</span>
                      <span className="font-medium bg-muted px-2 py-1 rounded-md text-xs">{type.count}</span>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
