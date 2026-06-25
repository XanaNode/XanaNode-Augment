import { useGetOverviewStats } from "@workspace/api-client-react";
import { Link } from "wouter";
import { FileText, LayoutDashboard, Brain, CheckCircle2, XCircle, ArrowRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getNodeColor } from "@/lib/node-colors";

function StatCard({
  label,
  value,
  icon: Icon,
  accent,
}: {
  label: string;
  value: number;
  icon: React.ElementType;
  accent?: boolean;
}) {
  return (
    <div
      className="rounded-xl p-5 border flex flex-col gap-3"
      style={{
        background: "var(--xana-surface)",
        borderColor: accent ? "var(--xana-accent-border)" : "var(--xana-panel-border)",
      }}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "var(--xana-text-muted)" }}>
          {label}
        </span>
        <Icon
          className="w-4 h-4"
          style={{ color: accent ? "var(--xana-accent)" : "var(--xana-text-muted)" }}
        />
      </div>
      <div
        className="text-4xl font-bold"
        style={{
          fontFamily: "var(--app-font-serif)",
          color: accent ? "var(--xana-accent)" : "var(--xana-text)",
        }}
      >
        {value}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { data: stats, isLoading } = useGetOverviewStats();

  if (isLoading) {
    return (
      <div className="p-6 md:p-10 max-w-5xl mx-auto w-full space-y-8">
        <Skeleton className="h-10 w-48" style={{ background: "var(--xana-surface)" }} />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-28" style={{ background: "var(--xana-surface)" }} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className="p-6 md:p-10 max-w-5xl mx-auto w-full space-y-10 animate-in fade-in slide-in-from-bottom-4 duration-500"
    >
      {/* Hero row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1
            className="text-4xl font-bold tracking-tight"
            style={{ fontFamily: "var(--app-font-serif)", color: "var(--xana-text)" }}
          >
            Workbench
          </h1>
          <p className="mt-2 text-sm" style={{ color: "var(--xana-text-muted)" }}>
            An overview of your knowledge extraction efforts.
          </p>
        </div>
        <Link
          href="/sessions/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors self-start sm:self-auto"
          style={{
            background: "var(--xana-accent)",
            color: "#04201a",
          }}
        >
          <FileText className="w-4 h-4" />
          New Session
        </Link>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Sessions" value={stats?.totalSessions ?? 0} icon={LayoutDashboard} />
        <StatCard label="Candidates" value={stats?.totalCandidates ?? 0} icon={Brain} />
        <StatCard label="Accepted" value={stats?.totalAccepted ?? 0} icon={CheckCircle2} accent />
        <StatCard label="Rejected" value={stats?.totalRejected ?? 0} icon={XCircle} />
      </div>

      {/* Lower grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {/* Recent sessions */}
        <div className="md:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2
              className="text-xl font-bold"
              style={{ fontFamily: "var(--app-font-serif)" }}
            >
              Recent Sessions
            </h2>
            <Link
              href="/sessions"
              className="text-sm flex items-center gap-1 transition-colors"
              style={{ color: "var(--xana-accent)" }}
            >
              View all <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="space-y-3">
            {!stats?.recentSessions?.length ? (
              <div
                className="p-10 text-center rounded-xl border border-dashed"
                style={{ borderColor: "var(--xana-panel-border)", color: "var(--xana-text-muted)" }}
              >
                No sessions yet. Time to read something new.
              </div>
            ) : (
              stats.recentSessions.map((session) => (
                <Link key={session.id} href={`/sessions/${session.id}`} className="block group">
                  <div
                    className="rounded-xl border p-4 transition-all duration-200 flex items-center justify-between gap-4"
                    style={{
                      background: "var(--xana-surface)",
                      borderColor: "var(--xana-panel-border)",
                    }}
                  >
                    <div className="min-w-0">
                      <h3
                        className="font-semibold text-base truncate transition-colors group-hover:text-[var(--xana-accent)]"
                        style={{ fontFamily: "var(--app-font-serif)" }}
                      >
                        {session.title}
                      </h3>
                      <div className="flex items-center gap-3 mt-1 text-xs" style={{ color: "var(--xana-text-muted)" }}>
                        <span>{new Date(session.createdAt).toLocaleDateString()}</span>
                        <span
                          className="px-1.5 py-0.5 rounded font-mono uppercase tracking-wide"
                          style={{ background: "var(--xana-surface-elevated)", fontSize: "0.65rem" }}
                        >
                          {session.status}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-none text-sm">
                      <div className="text-right">
                        <div className="font-semibold" style={{ color: "var(--xana-accent)" }}>
                          {session.acceptedCount} accepted
                        </div>
                        <div className="text-xs" style={{ color: "var(--xana-text-muted)" }}>
                          {session.candidateCount} candidates
                        </div>
                      </div>
                      <ArrowRight
                        className="w-4 h-4 transition-colors"
                        style={{ color: "var(--xana-text-muted)" }}
                      />
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>

        {/* Top node types */}
        <div className="space-y-4">
          <h2
            className="text-xl font-bold"
            style={{ fontFamily: "var(--app-font-serif)" }}
          >
            Top Node Types
          </h2>
          <div
            className="rounded-xl border overflow-hidden"
            style={{
              background: "var(--xana-surface)",
              borderColor: "var(--xana-panel-border)",
            }}
          >
            {!stats?.topNodeTypes?.length ? (
              <div className="p-5 text-sm text-center" style={{ color: "var(--xana-text-muted)" }}>
                No nodes extracted yet.
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: "var(--xana-panel-border)" }}>
                {stats.topNodeTypes.map((type) => (
                  <div
                    key={type.type}
                    className="flex justify-between items-center px-4 py-3"
                  >
                    <span
                      className={`text-xs font-medium px-2 py-1 rounded-md border capitalize ${getNodeColor(type.type)}`}
                    >
                      {type.type.replace("_", " ")}
                    </span>
                    <span
                      className="font-mono text-sm font-medium"
                      style={{ color: "var(--xana-text)" }}
                    >
                      {type.count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
