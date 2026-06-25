import { useGetSubstrate, getGetSubstrateQueryKey } from "@workspace/api-client-react";
import { Link, useParams } from "wouter";
import { ChevronLeft, FileJson, Package } from "lucide-react";
import { getNodeColor } from "@/lib/node-colors";
function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .substring(0, 60);
}

function toProtocolNodeId(rawId: string, type: string, title: string): string {
  return `xananode.augment:${type}/${slugify(title)}`;
}

function toProtocolRelId(fromProtocolId: string, type: string, toProtocolId: string): string {
  const fromSlug = fromProtocolId.split("/").pop() ?? "from";
  const toSlug = toProtocolId.split("/").pop() ?? "to";
  return `xananode.augment:relationship/${fromSlug}--${type}--${toSlug}`;
}

export default function SessionSubstrate() {
  const { id } = useParams();
  const sessionId = Number(id);
  const { data: substrate, isLoading } = useGetSubstrate(sessionId, {
    query: { enabled: !!sessionId, queryKey: getGetSubstrateQueryKey(sessionId) },
  });

  const handleExportJson = () => {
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

  const handleExportSubstrate = async () => {
    if (!substrate) return;

    const builtAt = new Date().toISOString();
    const nsId = `xananode.augment/session-${sessionId}`;

    const rawIdToProtocolId = new Map<string, string>();
    for (const node of substrate.nodes) {
      rawIdToProtocolId.set(node.id, toProtocolNodeId(node.id, node.type ?? "concept", node.title));
    }

    const protocolNodes = substrate.nodes.map((node) => {
      const protocolId = rawIdToProtocolId.get(node.id)!;
      const embeddedRels = substrate.relationships
        .filter((r) => r.from === node.id)
        .map((r) => {
          const toProtocol = rawIdToProtocolId.get(r.to);
          return toProtocol
            ? { to: toProtocol, type: r.type, title: r.title ?? undefined }
            : null;
        })
        .filter(Boolean);

      return {
        id: protocolId,
        title: node.title,
        type: node.type ?? "concept",
        summary: node.summary ?? undefined,
        importance: 3,
        ...(node.sourceFragment ? { source_fragment: node.sourceFragment } : {}),
        relationships: embeddedRels,
      };
    });

    const protocolRels = substrate.relationships
      .map((rel) => {
        const fromProtocol = rawIdToProtocolId.get(rel.from);
        const toProtocol = rawIdToProtocolId.get(rel.to);
        if (!fromProtocol || !toProtocol) return null;
        return {
          id: toProtocolRelId(fromProtocol, rel.type, toProtocol),
          from: fromProtocol,
          to: toProtocol,
          type: rel.type,
          ...(rel.title ? { title: rel.title } : {}),
        };
      })
      .filter(Boolean);

    const manifest = {
      id: nsId,
      name: substrate.sessionTitle,
      version: "1.0.0",
      namespace: "xananode.augment",
      schema_version: "xananode-core@0.5.0",
      description: `XanaNode substrate exported from Augment session: ${substrate.sessionTitle}`,
      repository: { type: "local", url: "local", default_branch: "main" },
      pack: {
        mode: "imported",
        built_by: "xananode.augment",
        portable: true,
        built_at: builtAt,
      },
    };

    function encodeFile(content: string): string {
      const bytes = new TextEncoder().encode(content);
      let binary = "";
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      return btoa(binary);
    }

    const archiveJson = JSON.stringify({
      kind: "xananode.substrate",
      media_type: "application/vnd.xananode.substrate+json+gzip",
      archive_version: "0.1.0",
      created_at: builtAt,
      source: {},
      manifest,
      files: [
        { path: "substrate.json", encoding: "base64", content: encodeFile(JSON.stringify(manifest, null, 2)) },
        { path: "nodes.json", encoding: "base64", content: encodeFile(JSON.stringify(protocolNodes, null, 2)) },
        { path: "relationships.json", encoding: "base64", content: encodeFile(JSON.stringify(protocolRels, null, 2)) },
      ],
    });

    const cs = new CompressionStream("gzip");
    const writer = cs.writable.getWriter();
    writer.write(new TextEncoder().encode(archiveJson));
    writer.close();
    const compressed = await new Response(cs.readable).arrayBuffer();

    const blob = new Blob([compressed], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugify(substrate.sessionTitle) || `session-${sessionId}`}.substrate`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (isLoading) {
    return (
      <div className="p-10 text-center" style={{ color: "var(--xana-text-muted)" }}>
        Loading substrate…
      </div>
    );
  }
  if (!substrate) {
    return (
      <div className="p-10 text-center" style={{ color: "var(--xana-text-muted)" }}>
        Substrate not found
      </div>
    );
  }

  const nodesByType = substrate.nodes.reduce(
    (acc, node) => {
      const type = node.type || "unknown";
      if (!acc[type]) acc[type] = [];
      acc[type].push(node);
      return acc;
    },
    {} as Record<string, typeof substrate.nodes>
  );

  return (
    <div className="max-w-5xl mx-auto p-6 md:p-10 w-full animate-in fade-in duration-500">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
        <div>
          <Link
            href={`/sessions/${sessionId}`}
            className="text-sm flex items-center gap-1 mb-4 transition-colors"
            style={{ color: "var(--xana-text-muted)" }}
          >
            <ChevronLeft className="w-4 h-4" /> Back to workspace
          </Link>
          <h1
            className="text-4xl font-bold tracking-tight"
            style={{ fontFamily: "var(--app-font-serif)" }}
          >
            Structured Substrate
          </h1>
          <p className="mt-2 text-sm" style={{ color: "var(--xana-text-muted)" }}>
            Exported knowledge from "{substrate.sessionTitle}"
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap self-start">
          <button
            onClick={handleExportSubstrate}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors"
            style={{
              background: "var(--xana-accent)",
              color: "#04201a",
            }}
          >
            <Package className="w-4 h-4" />
            Export .substrate
          </button>
          <button
            onClick={handleExportJson}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors"
            style={{
              background: "var(--xana-surface-elevated)",
              color: "var(--xana-text-muted)",
              border: "1px solid var(--xana-panel-border)",
            }}
          >
            <FileJson className="w-4 h-4" />
            Export JSON
          </button>
        </div>
      </div>

      {substrate.nodes.length === 0 ? (
        <div
          className="rounded-2xl border border-dashed p-16 text-center"
          style={{ borderColor: "var(--xana-panel-border)", color: "var(--xana-text-muted)" }}
        >
          <p
            className="text-lg italic mb-2"
            style={{ fontFamily: "var(--app-font-serif)" }}
          >
            No accepted nodes yet.
          </p>
          <p className="text-sm">Go back to the workspace and accept some candidate nodes first.</p>
        </div>
      ) : (
        <div className="space-y-12">
          {Object.entries(nodesByType).map(([type, nodes]) => (
            <div key={type}>
              <div
                className="flex items-center gap-3 mb-4 pb-3 border-b"
                style={{ borderColor: "var(--xana-panel-border)" }}
              >
                <span
                  className={`text-xs font-mono font-medium px-2 py-1 rounded-md border capitalize ${getNodeColor(type)}`}
                >
                  {type.replace("_", " ")}
                </span>
                <span className="text-sm" style={{ color: "var(--xana-text-muted)" }}>
                  {nodes.length} {nodes.length === 1 ? "node" : "nodes"}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {nodes.map((node) => (
                  <div
                    key={node.id}
                    className="rounded-xl border p-5"
                    style={{
                      background: "var(--xana-surface)",
                      borderColor: "var(--xana-panel-border)",
                    }}
                  >
                    <h3
                      className="font-semibold text-lg leading-snug mb-2"
                      style={{ fontFamily: "var(--app-font-serif)", color: "var(--xana-text)" }}
                    >
                      {node.title}
                    </h3>
                    {node.summary && (
                      <p className="text-sm leading-relaxed mb-3" style={{ color: "var(--xana-text-muted)" }}>
                        {node.summary}
                      </p>
                    )}
                    {node.sourceFragment && (
                      <blockquote
                        className="border-l-2 pl-4 py-1 text-xs italic rounded-r-md"
                        style={{
                          borderColor: "var(--xana-accent-border)",
                          background: "var(--xana-accent-soft)",
                          color: "var(--xana-text-muted)",
                          fontFamily: "var(--app-font-serif)",
                        }}
                      >
                        "{node.sourceFragment}"
                      </blockquote>
                    )}
                    <p
                      className="text-[0.6rem] font-mono mt-3"
                      style={{ color: "var(--xana-text-muted)", opacity: 0.5 }}
                    >
                      {toProtocolNodeId(node.id, node.type ?? "concept", node.title)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {substrate.relationships.length > 0 && (
            <div>
              <div
                className="flex items-center gap-3 mb-4 pb-3 border-b"
                style={{ borderColor: "var(--xana-panel-border)" }}
              >
                <span
                  className="text-xs font-mono font-medium px-2 py-1 rounded-md border"
                  style={{
                    background: "rgba(236,72,153,0.12)",
                    color: "#ec4899",
                    borderColor: "rgba(236,72,153,0.3)",
                  }}
                >
                  relationship
                </span>
                <span className="text-sm" style={{ color: "var(--xana-text-muted)" }}>
                  {substrate.relationships.length} links
                </span>
              </div>

              <div
                className="rounded-xl border overflow-hidden"
                style={{
                  background: "var(--xana-surface)",
                  borderColor: "var(--xana-panel-border)",
                }}
              >
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr
                      className="text-xs font-medium uppercase tracking-wider"
                      style={{
                        background: "var(--xana-surface-elevated)",
                        color: "var(--xana-text-muted)",
                        borderBottom: "1px solid var(--xana-panel-border)",
                      }}
                    >
                      <th className="px-4 py-3">From</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">To</th>
                    </tr>
                  </thead>
                  <tbody>
                    {substrate.relationships.map((rel) => {
                      const fromNode = substrate.nodes.find((n) => n.id === rel.from);
                      const toNode = substrate.nodes.find((n) => n.id === rel.to);
                      return (
                        <tr
                          key={rel.id}
                          className="border-t"
                          style={{ borderColor: "var(--xana-panel-border)" }}
                        >
                          <td
                            className="px-4 py-3 truncate max-w-[180px]"
                            style={{ fontFamily: "var(--app-font-serif)", color: "var(--xana-text)" }}
                            title={fromNode?.title}
                          >
                            {fromNode?.title || rel.from}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className="text-[0.65rem] font-mono px-1.5 py-0.5 rounded"
                              style={{
                                background: "rgba(236,72,153,0.1)",
                                color: "#ec4899",
                              }}
                            >
                              {rel.type}
                            </span>
                          </td>
                          <td
                            className="px-4 py-3 truncate max-w-[180px]"
                            style={{ fontFamily: "var(--app-font-serif)", color: "var(--xana-text)" }}
                            title={toNode?.title}
                          >
                            {toNode?.title || rel.to}
                          </td>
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
