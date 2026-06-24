import { useGetSubstrate, getGetSubstrateQueryKey } from "@workspace/api-client-react";
import { Link, useParams } from "wouter";
import { ChevronLeft, Download, FileJson } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getNodeColor } from "@/lib/node-colors";

export default function SessionSubstrate() {
  const { id } = useParams();
  const sessionId = Number(id);
  const { data: substrate, isLoading } = useGetSubstrate(sessionId, { query: { enabled: !!sessionId, queryKey: getGetSubstrateQueryKey(sessionId) } });

  const handleExport = () => {
    if (!substrate) return;
    const blob = new Blob([JSON.stringify(substrate, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `substrate-${sessionId}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (isLoading) return <div className="p-8 text-center">Loading substrate...</div>;
  if (!substrate) return <div className="p-8 text-center">Substrate not found</div>;

  const nodesByType = substrate.nodes.reduce((acc, node) => {
    const type = node.type || 'unknown';
    if (!acc[type]) acc[type] = [];
    acc[type].push(node);
    return acc;
  }, {} as Record<string, typeof substrate.nodes>);

  return (
    <div className="max-w-5xl mx-auto p-8 w-full animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <Link href={`/sessions/${sessionId}`} className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1 mb-4">
            <ChevronLeft className="w-4 h-4" /> Back to workspace
          </Link>
          <h1 className="text-4xl font-serif font-medium text-foreground tracking-tight">Structured Substrate</h1>
          <p className="text-muted-foreground mt-2 font-sans">
            Exported knowledge from "{substrate.sessionTitle}"
          </p>
        </div>
        <Button onClick={handleExport} className="gap-2 shadow-sm">
          <FileJson className="w-4 h-4" />
          Export JSON
        </Button>
      </div>

      {substrate.nodes.length === 0 ? (
        <Card className="bg-card/50 border-dashed">
          <CardContent className="p-12 text-center">
            <p className="text-muted-foreground font-serif text-lg">No accepted nodes yet.</p>
            <p className="text-sm mt-2">Go back to the workspace and accept some candidate nodes first.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-12">
          {Object.entries(nodesByType).map(([type, nodes]) => (
            <div key={type}>
              <h2 className="text-xl font-serif font-medium mb-4 flex items-center gap-3 capitalize border-b border-border pb-2">
                <Badge className={`font-mono text-sm shadow-none ${getNodeColor(type)}`}>{type.replace('_', ' ')}</Badge>
                <span className="text-muted-foreground text-sm font-sans font-normal">{nodes.length} items</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {nodes.map(node => (
                  <Card key={node.id} className="bg-card shadow-sm">
                    <CardContent className="p-5">
                      <h3 className="font-serif font-medium text-lg leading-tight mb-2">{node.title}</h3>
                      {node.summary && <p className="text-sm text-foreground/80 mb-3">{node.summary}</p>}
                      {node.sourceFragment && (
                        <blockquote className="border-l-2 border-primary/20 pl-3 py-0.5 text-xs font-serif italic text-muted-foreground bg-muted/30">
                          "{node.sourceFragment}"
                        </blockquote>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          ))}

          {substrate.relationships.length > 0 && (
            <div>
              <h2 className="text-xl font-serif font-medium mb-4 border-b border-border pb-2">Relationships</h2>
              <div className="bg-card rounded-lg border border-border overflow-hidden">
                <table className="w-full text-sm text-left">
                  <thead className="bg-muted/50 font-medium text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 border-b">From</th>
                      <th className="px-4 py-3 border-b">Type</th>
                      <th className="px-4 py-3 border-b">To</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {substrate.relationships.map(rel => {
                      const fromNode = substrate.nodes.find(n => n.id === rel.from);
                      const toNode = substrate.nodes.find(n => n.id === rel.to);
                      return (
                        <tr key={rel.id} className="hover:bg-muted/20">
                          <td className="px-4 py-3 font-serif truncate max-w-[200px]" title={fromNode?.title}>{fromNode?.title || rel.from}</td>
                          <td className="px-4 py-3"><Badge variant="outline" className="font-mono text-[10px]">{rel.type}</Badge></td>
                          <td className="px-4 py-3 font-serif truncate max-w-[200px]" title={toNode?.title}>{toNode?.title || rel.to}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
