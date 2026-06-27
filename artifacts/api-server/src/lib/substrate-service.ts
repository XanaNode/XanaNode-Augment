import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  getSession,
  listSessionCandidates,
  updateSession,
  createSession,
  createCandidates,
  updateCandidate,
  type StoredSession
} from "./local-store";
import {
  fetchUrlText,
  fetchWikipediaText,
  fetchWikipediaFileText,
  isWikipediaFileUrl,
  isWikipediaUrl,
  parsePdfText,
  fetchGithubText,
  type AcceptedNodeSummary
} from "./extractor";
import { extractCandidatesLocally, suggestRelationshipsLocally } from "./local-extractor";
import { logger } from "./logger";

function slugify(value: string, fallback = "node"): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96) || fallback;
}

function sessionNamespace(session: StoredSession) {
  return `xananode.augment.session-${session.id}`;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));

function resolveRuntimeModulePath(...relativeCandidates: string[]) {
  for (const relativeCandidate of relativeCandidates) {
    const candidate = path.resolve(currentDir, relativeCandidate);
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Could not resolve runtime module from ${currentDir}. Tried: ${relativeCandidates.join(", ")}`
  );
}

async function loadCoreValidate() {
  const moduleUrl = pathToFileURL(resolveRuntimeModulePath(
    "../../../..//XanaNode-Core-SDK/src/validate.js",
    "../../../../../XanaNode-Core-SDK/src/validate.js"
  )).href;
  return await import(moduleUrl);
}

async function loadWorkspaceArchive() {
  const moduleUrl = pathToFileURL(resolveRuntimeModulePath(
    "../../../..//XanaNode-Workspace/src/archive.js",
    "../../../../../XanaNode-Workspace/src/archive.js"
  )).href;
  return await import(moduleUrl);
}

function protocolNodeId(namespace: string, nodeType: string, title: string, index: number) {
  return `${namespace}:${slugify(nodeType, "concept")}/${slugify(title, `node-${index + 1}`)}`;
}

function protocolRelationshipId(namespace: string, relationshipType: string, fromId: string, toId: string, index: number) {
  const fromTail = slugify(String(fromId).split("/").at(-1) || `from-${index + 1}`);
  const toTail = slugify(String(toId).split("/").at(-1) || `to-${index + 1}`);
  return `${namespace}:rel/${fromTail}-${slugify(relationshipType, "related-to")}-${toTail}-${index + 1}`;
}

function parseLabeledLine(text: string, label: string) {
  const match = text.match(new RegExp(`^${label}:\\s*(.+)$`, "mi"));
  return match?.[1]?.trim() || "";
}

function buildWikipediaFileCandidates(text: string) {
  const sourceTitle = parseLabeledLine(text, "Wikipedia File") || "Wikipedia File";
  const mediaUrl = parseLabeledLine(text, "Media URL");
  const pageUrl = parseLabeledLine(text, "File Page URL");
  const mimeType = parseLabeledLine(text, "MIME Type");
  const creator = parseLabeledLine(text, "Creator");
  const credit = parseLabeledLine(text, "Credit");
  const license = parseLabeledLine(text, "License");
  const licenseUrl = parseLabeledLine(text, "License URL");
  const description = text.match(/=== File Description ===\s*([\s\S]+)$/m)?.[1]?.trim() || "";
  const mediaTitle = sourceTitle.replace(/^File:\s*/i, "").trim() || sourceTitle;

  const mediaSummaryParts = [];
  if (description) mediaSummaryParts.push(description);
  if (mimeType) mediaSummaryParts.push(`MIME type: ${mimeType}.`);
  if (creator) mediaSummaryParts.push(`Creator: ${creator}.`);
  if (license) mediaSummaryParts.push(`License: ${license}.`);

  const sourceSummaryParts = [];
  if (description) sourceSummaryParts.push(description);
  sourceSummaryParts.push("Wikipedia file page preserving source attribution, licensing, and the downloadable asset.");
  if (credit) sourceSummaryParts.push(`Credit: ${credit}.`);
  if (licenseUrl) sourceSummaryParts.push(`License URL: ${licenseUrl}.`);

  return {
    nodes: [
      {
        kind: "node" as const,
        nodeType: "source",
        title: sourceTitle,
        summary: sourceSummaryParts.join(" ").trim(),
        sourceFragment: [
          pageUrl ? `File page: ${pageUrl}` : "",
          mediaUrl ? `Media URL: ${mediaUrl}` : "",
          creator ? `Creator: ${creator}` : "",
          credit ? `Credit: ${credit}` : "",
          license ? `License: ${license}` : "",
          licenseUrl ? `License URL: ${licenseUrl}` : "",
          description ? `Description: ${description}` : ""
        ].filter(Boolean).join("\n"),
        confidence: 0.99
      },
      {
        kind: "node" as const,
        nodeType: "media",
        title: mediaTitle,
        summary: mediaSummaryParts.join(" ").trim() || `Media captured from ${pageUrl || "the linked Wikipedia file page"}.`,
        sourceFragment: [
          mediaUrl ? `Media URL: ${mediaUrl}` : "",
          mimeType ? `MIME Type: ${mimeType}` : "",
          creator ? `Creator: ${creator}` : "",
          license ? `License: ${license}` : "",
          description ? `Description: ${description}` : ""
        ].filter(Boolean).join("\n"),
        confidence: 0.99
      }
    ],
    relationships: [
      {
        kind: "relationship" as const,
        relationshipType: "has_primary_media",
        title: `${sourceTitle} has primary media ${mediaTitle}`.slice(0, 200),
        summary: "The Wikipedia file page provides the primary downloadable media asset.",
        sourceFragment: mediaUrl || pageUrl || null,
        confidence: 0.99,
        fromTitle: sourceTitle,
        toTitle: mediaTitle
      }
    ]
  };
}

export async function resolveSessionSourceText(session: StoredSession) {
  let text = session.sourceText ?? "";

  if (session.sourceType === "url" && session.sourceUrl) {
    text = isWikipediaFileUrl(session.sourceUrl)
      ? await fetchWikipediaFileText(session.sourceUrl)
      : isWikipediaUrl(session.sourceUrl)
        ? await fetchWikipediaText(session.sourceUrl)
        : await fetchUrlText(session.sourceUrl);
    await updateSession(session.id, { sourceText: text });
  } else if (session.sourceType === "pdf" && session.sourceText) {
    text = await parsePdfText(session.sourceText);
    await updateSession(session.id, { sourceText: text });
  } else if (session.sourceType === "github" && session.sourceUrl) {
    text = await fetchGithubText(session.sourceUrl);
    await updateSession(session.id, { sourceText: text });
  }

  return text;
}

export async function extractCandidatesForSession(sessionId: number) {
  const session = await getSession(sessionId);
  if (!session) {
    throw new Error("Session not found");
  }

  await updateSession(sessionId, { status: "extracting" });

  try {
    const text = await resolveSessionSourceText(session);

    if (!text.trim()) {
      await updateSession(sessionId, { status: "failed" });
      throw new Error("No source text to extract from");
    }

    const extracted = session.sourceType === "url" && session.sourceUrl && isWikipediaFileUrl(session.sourceUrl)
      ? (() => {
        const wikipediaFile = buildWikipediaFileCandidates(text);
        return [...wikipediaFile.nodes, ...wikipediaFile.relationships];
      })()
      : extractCandidatesLocally(text);
    const nodeCandidates = extracted.filter((candidate) => candidate.kind === "node");
    const relCandidates = extracted.filter((candidate) => candidate.kind === "relationship");

    let insertedNodes: { id: number; title: string }[] = [];

    if (nodeCandidates.length > 0) {
      insertedNodes = (await createCandidates(
        nodeCandidates.map((candidate) => ({
          sessionId,
          kind: "node" as const,
          nodeType: candidate.nodeType ?? "concept",
          relationshipType: null,
          title: candidate.title,
          summary: candidate.summary ?? null,
          sourceFragment: candidate.sourceFragment ?? null,
          confidence: candidate.confidence,
          status: "pending" as const,
          reviewNote: null,
          fromCandidateId: null,
          toCandidateId: null,
        })),
      )).map((node) => ({ id: node.id, title: node.title }));
    }

    const titleToId = new Map(insertedNodes.map((node) => [node.title, node.id]));
    const validRels = relCandidates.filter(
      (candidate) =>
        candidate.fromTitle &&
        candidate.toTitle &&
        titleToId.has(candidate.fromTitle) &&
        titleToId.has(candidate.toTitle)
    );

    if (validRels.length > 0) {
      await createCandidates(
        validRels.map((candidate) => ({
          sessionId,
          kind: "relationship" as const,
          nodeType: null,
          relationshipType: candidate.relationshipType ?? "related_to",
          title: candidate.title,
          summary: candidate.summary ?? null,
          sourceFragment: candidate.sourceFragment ?? null,
          confidence: candidate.confidence,
          status: "pending" as const,
          reviewNote: null,
          fromCandidateId: titleToId.get(candidate.fromTitle!) ?? null,
          toCandidateId: titleToId.get(candidate.toTitle!) ?? null,
        }))
      );
    }

    const totalExtracted = nodeCandidates.length + validRels.length;
    await updateSession(sessionId, {
      status: "ready",
      candidateCount: totalExtracted,
      acceptedCount: 0,
      rejectedCount: 0,
    });

    return {
      extractedCount: totalExtracted,
      nodeCount: nodeCandidates.length,
      relationshipCount: validRels.length,
      message: `Extracted ${nodeCandidates.length} nodes and ${validRels.length} relationships`
    };
  } catch (error) {
    await updateSession(sessionId, { status: "failed" });
    throw error;
  }
}

export async function acceptSessionCandidates(sessionId: number, options: { kind?: "node" | "relationship" } = {}) {
  const candidates = await listSessionCandidates(sessionId);
  const pending = candidates.filter((candidate) =>
    candidate.status === "pending" && (!options.kind || candidate.kind === options.kind)
  );
  for (const candidate of pending) {
    await updateCandidate(candidate.id, { status: "accepted" });
  }
  await refreshSessionCounts(sessionId);
  return pending.length;
}

export async function suggestRelationshipsForSession(sessionId: number) {
  const allCandidates = await listSessionCandidates(sessionId);
  const accepted = allCandidates.filter(
    (candidate) => candidate.kind === "node" && candidate.status === "accepted" && candidate.nodeType
  );
  if (accepted.length < 2) {
    return { extractedCount: 0, message: "Need at least 2 accepted nodes to suggest relationships" };
  }
  const nodeSummaries: AcceptedNodeSummary[] = accepted.map((candidate) => ({
    id: candidate.id,
    title: candidate.title,
    nodeType: candidate.nodeType!,
    summary: candidate.summary,
  }));
  const suggested = suggestRelationshipsLocally(nodeSummaries);
  if (suggested.length > 0) {
    await createCandidates(
      suggested.map((relationship) => ({
        sessionId,
        kind: "relationship" as const,
        nodeType: null,
        relationshipType: relationship.relationshipType,
        title: relationship.title,
        summary: relationship.summary,
        sourceFragment: null,
        confidence: relationship.confidence,
        status: "pending" as const,
        reviewNote: null,
        fromCandidateId: relationship.fromId,
        toCandidateId: relationship.toId,
      }))
    );
  }
  await refreshSessionCounts(sessionId);
  return {
    extractedCount: suggested.length,
    message: `Suggested ${suggested.length} relationships between ${accepted.length} accepted nodes`
  };
}

export async function buildAcceptedSessionEnvelope(sessionId: number) {
  const session = await getSession(sessionId);
  if (!session) throw new Error("Session not found");

  const accepted = (await listSessionCandidates(sessionId)).filter((candidate) => candidate.status === "accepted");
  const namespace = sessionNamespace(session);
  const nodeCandidates = accepted.filter((candidate) => candidate.kind === "node");
  const nodeIdMap = new Map<number, string>();

  const nodes = nodeCandidates.map((candidate, index) => {
    const protocolId = protocolNodeId(namespace, candidate.nodeType ?? "concept", candidate.title, index);
    nodeIdMap.set(candidate.id, protocolId);
    return {
      id: protocolId,
      type: candidate.nodeType ?? "concept",
      title: candidate.title,
      importance: 3,
      summary: candidate.summary ?? candidate.sourceFragment ?? `Accepted ${candidate.nodeType ?? "concept"} candidate from Augment session ${session.id}.`,
      content: candidate.sourceFragment || candidate.summary || undefined,
      created_at: candidate.createdAt,
      source_fragment: candidate.sourceFragment ?? undefined,
      relationships: []
    };
  });

  const relationships = accepted
    .filter(
      (candidate) =>
        candidate.kind === "relationship" &&
        candidate.fromCandidateId != null &&
        candidate.toCandidateId != null &&
        nodeIdMap.has(candidate.fromCandidateId) &&
        nodeIdMap.has(candidate.toCandidateId)
    )
    .map((candidate, index) => ({
      id: protocolRelationshipId(
        namespace,
        candidate.relationshipType ?? "related_to",
        nodeIdMap.get(candidate.fromCandidateId!)!,
        nodeIdMap.get(candidate.toCandidateId!)!,
        index
      ),
      source: nodeIdMap.get(candidate.fromCandidateId!)!,
      target: nodeIdMap.get(candidate.toCandidateId!)!,
      type: candidate.relationshipType ?? "related_to",
      asserted_at: candidate.createdAt,
      summary: candidate.summary || candidate.title,
      confidence: String(candidate.confidence)
    }));

  const manifest = {
    id: namespace,
    name: session.title,
    version: "0.1.0",
    namespace,
    description: `Headless Augment export for session ${session.id}.`,
    repository: {
      type: "git",
      url: "local",
      default_branch: "main"
    },
    schema_version: "xananode-core@0.5.0",
    build_metadata: {
      built_by: "xananode-augment",
      generated_at: new Date().toISOString()
    }
  };

  const { validateSubstrateArtifacts } = await loadCoreValidate();
  const validation = validateSubstrateArtifacts({
    manifest,
    protocolNodes: nodes,
    relationships
  });

  return {
    format: "xananode.substrate-bundle@0.1.0",
    generated_at: new Date().toISOString(),
    manifest,
    counts: {
      nodes: nodes.length,
      relationships: relationships.length
    },
    nodes,
    relationships,
    validation
  };
}

export async function writeAcceptedSessionArchive(sessionId: number, outputPath: string) {
  const envelope = await buildAcceptedSessionEnvelope(sessionId);
  const { createSubstrateArchive } = await loadWorkspaceArchive();
  const targetPath = path.resolve(outputPath);
  const stats = fs.existsSync(targetPath) ? fs.statSync(targetPath) : null;
  const outputDir = stats?.isDirectory() ? targetPath : path.dirname(targetPath);
  const archivePath = stats?.isDirectory()
    ? path.join(outputDir, `${slugify(envelope.manifest.namespace, "augment-session")}.substrate`)
    : targetPath;

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "xananode-augment-"));
  try {
    fs.writeFileSync(path.join(tempDir, "substrate.json"), JSON.stringify(envelope.manifest, null, 2));
    fs.writeFileSync(path.join(tempDir, "nodes.json"), JSON.stringify({ nodes: envelope.nodes }, null, 2));
    fs.writeFileSync(path.join(tempDir, "relationships.json"), JSON.stringify({ relationships: envelope.relationships }, null, 2));
    createSubstrateArchive(tempDir, archivePath, {
      manifest: envelope.manifest,
      source: {
        tool: "xananode-augment",
        session_id: sessionId
      }
    });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
  return {
    archivePath,
    envelope
  };
}

export async function createExtractedSession(input: {
  title: string;
  sourceType: "text" | "url" | "pdf" | "github";
  sourceText?: string | null;
  sourceUrl?: string | null;
}) {
  const session = await createSession({
    title: input.title,
    sourceType: input.sourceType,
    sourceText: input.sourceText ?? null,
    sourceUrl: input.sourceUrl ?? null
  });
  const extraction = await extractCandidatesForSession(session.id);
  return { session, extraction };
}

export async function refreshSessionCounts(sessionId: number) {
  const candidates = await listSessionCandidates(sessionId);
  const total = candidates.length;
  const accepted = candidates.filter((candidate) => candidate.status === "accepted").length;
  const rejected = candidates.filter((candidate) => candidate.status === "rejected").length;

  await updateSession(sessionId, {
    candidateCount: total,
    acceptedCount: accepted,
    rejectedCount: rejected,
  });
}

export async function logServiceReady(port: number, host: string) {
  logger.info({ port, host }, "XanaNode Augment headless service listening");
}
