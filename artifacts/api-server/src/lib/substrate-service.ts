import { suggestCrossSourceIdentities, isIdentitySuggestion } from "./identity-suggestions";
import { textBlocks } from "./preprocess";
import { createHash } from "node:crypto";
import { suggestContextRelationships } from "./context-relationships";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  getSession,
  listAllCandidates,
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
  parseDocxText,
  parseEpubText,
  parsePdfText,
  fetchGithubText,
  type ExtractedCandidate,
  type AcceptedNodeSummary
} from "./extractor";

import { extractCandidatesWithGliner2 } from "./gliner2-extractor";
import { extractCandidatesWithSchema } from "./schema-extractor";
import { logger } from "./logger";

type SessionExtractedNodeCandidate = ExtractedCandidate & {
  kind: "node";
  nodeType: string;
};

type SessionExtractedRelationshipCandidate = ExtractedCandidate & {
  kind: "relationship";
  relationshipType: string;
  fromTitle: string;
  toTitle: string;
};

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
    "../../../../../node_modules/@xananode/core/src/validate.js",
    "../../../../node_modules/@xananode/core/src/validate.js",
    "../../../../xananode-core/src/validate.js",
    "../../../..//XanaNode-Core-SDK/src/validate.js",
    "../../../../../XanaNode-Core-SDK/src/validate.js"
  )).href;
  return await import(moduleUrl);
}

async function loadWorkspaceArchive() {
  const moduleUrl = pathToFileURL(resolveRuntimeModulePath(
    "../../../../../node_modules/@xananode/workspace/src/archive.js",
    "../../../../node_modules/@xananode/workspace/src/archive.js",
    "../../../../xananode-workspace-repo/src/archive.js",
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

function normalizeText(value: string) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function parseSectionLines(text: string, heading: string) {
  const match = String(text || "").match(new RegExp(`=== ${heading} ===\\s*([\\s\\S]+?)(?:\\n=== |$)`, "m"));
  if (!match?.[1]) return [];
  return match[1]
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function encodeWikipediaTitle(title: string) {
  return encodeURIComponent(String(title || "").trim().replace(/\s+/g, "_"));
}

function buildWikipediaArticleUrl(baseUrl: string, title: string) {
  try {
    const parsed = new URL(baseUrl);
    parsed.pathname = `/wiki/${encodeWikipediaTitle(title)}`;
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return "";
  }
}

function parseWikipediaArticleMetadata(text: string) {
  const title = parseLabeledLine(text, "Wikipedia Article") || "Wikipedia Article";
  const url = parseLabeledLine(text, "URL");
  const categories = parseLabeledLine(text, "Categories")
    .split("|")
    .map((value) => value.trim())
    .filter(Boolean);
  const links = parseSectionLines(text, "Related Articles \\(Wikipedia Internal Links\\)");
  return { title, url, categories, links };
}

function wikipediaArticleTextForExtraction(text: string) {
  const match = String(text || "").match(/=== Article Text ===\s*([\s\S]+?)(?:\n=== Related Articles \(Wikipedia Internal Links\) ===|$)/m);
  return match?.[1]?.trim() || text;
}

async function extractSchemaFirstCandidates(text: string): Promise<ExtractedCandidate[]> {
  const schemaCandidates = extractCandidatesWithSchema(text);
  const glinerCandidates = await extractCandidatesWithGliner2(text);
  if (glinerCandidates === null) return schemaCandidates.map(c => ({...c, evidence: {...c.evidence!, extractionMode: "schema_fallback", needsReview: true, reviewReason: "GLiNER2 unavailable; heuristic extraction requires review."}}));
  // Entity recognition supplements events, never replaces them.
  const recognized = new Set([...glinerCandidates, ...schemaCandidates.filter(c=>c.nodeType === "event")].filter(c=>c.kind === "node").map(c=>c.title.toLowerCase().trim()));
  // Keep events without reintroducing capitalized-word guesses as recognized entities.
  const candidates = [...glinerCandidates, ...schemaCandidates.filter(c => c.nodeType === "event" || c.kind === "relationship" && recognized.has(c.fromTitle?.toLowerCase().trim() || "") && recognized.has(c.toTitle?.toLowerCase().trim() || ""))];
  const merged = new Map<string, ExtractedCandidate>();
  for (const candidate of candidates) {
    const key = candidate.kind === "node" ? `${candidate.nodeType}:${candidate.title.toLowerCase().trim()}` : `rel:${candidate.fromTitle}:${candidate.relationshipType}:${candidate.toTitle}:${candidate.evidence?.sourceOffsets?.start}`;
    const previous = merged.get(key);
    if (!previous) merged.set(key, candidate);
    else if (candidate.kind === "node") previous.evidence = { ...previous.evidence!, supportingExtractions: [...(previous.evidence?.supportingExtractions as unknown[] || []), candidate.evidence] };
  }
  return [...merged.values()];
}

async function extractWikipediaArticleCandidates(text: string): Promise<ExtractedCandidate[]> {
  const articleText = wikipediaArticleTextForExtraction(text);
  const offset = text.indexOf(articleText);
  const candidates = await extractSchemaFirstCandidates(articleText);
  function rebase(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(rebase);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, (key === "start" || key === "end") && typeof v === "number" ? v + Math.max(0, offset) : rebase(v)]));
    return value;
  }
  return candidates.map(c => ({...c, evidence: c.evidence ? rebase(c.evidence) as typeof c.evidence : undefined}));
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
        candidateKey: "file-source",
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
        candidateKey: "file-media",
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
        sourceFragment: mediaUrl || pageUrl || undefined,
        confidence: 0.99,
        fromKey: "file-source",
        toKey: "file-media",
        fromTitle: sourceTitle,
        toTitle: mediaTitle
      }
    ]
  };
}

function isNodeCandidate(candidate: ExtractedCandidate): candidate is SessionExtractedNodeCandidate {
  return candidate.kind === "node" && typeof candidate.nodeType === "string" && candidate.nodeType.length > 0;
}

function isRelationshipCandidate(candidate: ExtractedCandidate): candidate is SessionExtractedRelationshipCandidate {
  return candidate.kind === "relationship"
    && typeof candidate.relationshipType === "string"
    && candidate.relationshipType.length > 0
    && typeof candidate.fromTitle === "string"
    && candidate.fromTitle.length > 0
    && typeof candidate.toTitle === "string"
    && candidate.toTitle.length > 0;
}

export async function resolveSessionSourceText(session: StoredSession) {
  if (!session.sourceInput) await updateSession(session.id, { sourceInput: { sourceType: session.sourceType, sourceText: session.sourceText, sourceUrl: session.sourceUrl } });
  let text = session.sourceInput?.sourceText ?? session.sourceText ?? "";

  if (session.sourceType === "url" && session.sourceUrl) {
    text = isWikipediaFileUrl(session.sourceUrl)
      ? await fetchWikipediaFileText(session.sourceUrl)
      : isWikipediaUrl(session.sourceUrl)
        ? await fetchWikipediaText(session.sourceUrl)
        : await fetchUrlText(session.sourceUrl, async (raw, extractedText) => { await updateSession(session.id, { sourceSnapshot: {raw,mediaType:"text/html",extractedText,blocks:textBlocks(extractedText),offsetUnit:"UTF-16 code units in extractedText"} }); });
    await updateSession(session.id, { sourceText: text });
  } else if (session.sourceType === "pdf" && session.sourceText) {
    text = await parsePdfText(text);
    await updateSession(session.id, { sourceText: text });
  } else if (session.sourceType === "docx" && session.sourceText) {
    text = await parseDocxText(text);
    await updateSession(session.id, { sourceText: text });
  } else if (session.sourceType === "epub" && session.sourceText) {
    text = await parseEpubText(text);
    await updateSession(session.id, { sourceText: text });
  } else if (session.sourceType === "github" && session.sourceUrl) {
    text = await fetchGithubText(session.sourceUrl);
    await updateSession(session.id, { sourceText: text });
  }

  return text;
}

// Explicit extraction keys take precedence. Legacy titles resolve only when unique.
export function resolveCandidateEndpoint(nodes: Array<{id: number; title: string; candidateKey?: string}>, key?: string, title?: string): number | null {
  const matches = nodes.filter(node => key !== undefined ? node.candidateKey === key : node.title === title);
  return matches.length === 1 ? matches[0].id : null;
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

    const extracted: ExtractedCandidate[] = session.sourceType === "url" && session.sourceUrl && isWikipediaFileUrl(session.sourceUrl)
      ? (() => {
        const wikipediaFile = buildWikipediaFileCandidates(text);
        return [...wikipediaFile.nodes, ...wikipediaFile.relationships];
      })()
      : session.sourceType === "url" && session.sourceUrl && isWikipediaUrl(session.sourceUrl)
        ? await extractWikipediaArticleCandidates(text)
        : await extractSchemaFirstCandidates(text);
    const nodeCandidates = extracted.filter(isNodeCandidate);
    const relCandidates = extracted.filter(isRelationshipCandidate);

    let insertedNodes: { id: number; title: string; candidateKey?: string }[] = [];

    if (nodeCandidates.length > 0) {
      insertedNodes = (await createCandidates(
        nodeCandidates.map((candidate) => ({
          sessionId,
          kind: "node" as const,
          nodeType: candidate.nodeType,
          relationshipType: null,
          title: candidate.title,
          summary: candidate.summary ?? null,
          sourceFragment: candidate.sourceFragment ?? null,
          confidence: candidate.confidence,
          status: "pending" as const,
          reviewNote: null,
          fromCandidateId: null,
          toCandidateId: null,
          evidence: candidate.evidence ? candidate.evidence as unknown as Record<string, unknown> : null,
        })),
      )).map((node, index) => ({ id: node.id, title: node.title, candidateKey: nodeCandidates[index].candidateKey }));
    }

    const validRels = relCandidates.map(candidate => ({
      ...candidate,
      fromCandidateId: resolveCandidateEndpoint(insertedNodes, candidate.fromKey, candidate.fromTitle),
      toCandidateId: resolveCandidateEndpoint(insertedNodes, candidate.toKey, candidate.toTitle),
    }));

    if (validRels.length > 0) {
      await createCandidates(
        validRels.map((candidate) => ({
          sessionId,
          kind: "relationship" as const,
          nodeType: null,
          relationshipType: candidate.relationshipType,
          title: candidate.title,
          summary: candidate.summary ?? null,
          sourceFragment: candidate.sourceFragment ?? null,
          confidence: candidate.confidence,
          status: "pending" as const,
          reviewNote: candidate.fromCandidateId == null || candidate.toCandidateId == null ? "Unresolved endpoint: missing or ambiguous identity; review required." : null,
          fromCandidateId: candidate.fromCandidateId,
          toCandidateId: candidate.toCandidateId,
          evidence: { ...(candidate.evidence || {}), endpointReferences: { fromKey: candidate.fromKey, toKey: candidate.toKey, fromTitle: candidate.fromTitle, toTitle: candidate.toTitle } },
        }))
      );
    }

    const crossSource = await suggestCrossSourceIdentities(sessionId);
    const totalExtracted = nodeCandidates.length + validRels.length + crossSource.length;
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
    candidate.status === "pending" && !isIdentitySuggestion(candidate) && (!options.kind || candidate.kind === options.kind)
  );
  for (const candidate of pending) {
    await updateCandidate(candidate.id, { status: "accepted" });
  }
  await refreshSessionCounts(sessionId);
  return pending.length;
}

export async function suggestRelationshipsForSession(sessionId: number) {
  const crossSource = await suggestCrossSourceIdentities(sessionId);
  await refreshSessionCounts(sessionId);
  const allCandidates = await listSessionCandidates(sessionId);
  const accepted = allCandidates.filter(
    (candidate) => candidate.kind === "node" && candidate.status === "accepted" && candidate.nodeType
  );
  if (accepted.length < 2) {
    return { extractedCount: crossSource.length, message: `Suggested ${crossSource.length} cross-source matches. Local relationship discovery needs two accepted nodes.` };
  }
  const nodeSummaries: AcceptedNodeSummary[] = accepted.map((candidate) => ({
    id: candidate.id,
    title: candidate.title,
    nodeType: candidate.nodeType!,
    summary: candidate.summary,
  }));
  const session = await getSession(sessionId);
  const source = session?.sourceText || "";
  const sourceHash = createHash("sha256").update(source).digest("hex");
  const suggested = suggestContextRelationships(nodeSummaries, source).filter(r => !allCandidates.some(c =>
    c.kind === "relationship" && c.fromCandidateId === r.fromId && c.toCandidateId === r.toId && c.relationshipType === r.relationshipType && c.sourceFragment === r.sourceFragment));
  if (suggested.length > 0) {
    await createCandidates(
      suggested.map((relationship) => ({
        sessionId,
        kind: "relationship" as const,
        nodeType: null,
        relationshipType: relationship.relationshipType,
        title: relationship.title,
        summary: relationship.summary,
        sourceFragment: relationship.sourceFragment ?? null,
        evidence: { ...relationship.evidence, sourceTextHash: sourceHash, offsetBasis: "session extracted text" },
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
    extractedCount: suggested.length + crossSource.length,
    message: `Suggested ${suggested.length} local relationships and ${crossSource.length} cross-source matches`
  };
}

export async function buildAcceptedSessionEnvelope(sessionId: number, includeIdentityLinks = true) {
  const session = await getSession(sessionId);
  if (!session) throw new Error("Session not found");

  const accepted = (await listSessionCandidates(sessionId)).filter((candidate) => candidate.status === "accepted");
  const namespace = sessionNamespace(session);
  const nodeCandidates = accepted.filter((candidate) => candidate.kind === "node");
  const nodeIdMap = new Map<number, string>();
  const generatedCompanionNodes: Array<Record<string, unknown>> = [];
  const generatedCompanionRelationships: Array<Record<string, unknown>> = [];
  const wikipediaArticleMetadata = session.sourceType === "url" && session.sourceUrl && isWikipediaUrl(session.sourceUrl)
    ? parseWikipediaArticleMetadata(session.sourceText || "")
    : null;
  const linkedTitleMap = new Map<string, string>();
  for (const linkedTitle of wikipediaArticleMetadata?.links || []) {
    linkedTitleMap.set(normalizeText(linkedTitle), linkedTitle);
  }
  let mainWikipediaSourceId = "";

  const nodes = nodeCandidates.map((candidate, index) => {
    const protocolId = `${namespace}:record/candidate-${candidate.id}`;
    nodeIdMap.set(candidate.id, protocolId);
    const sourceFragment = candidate.sourceFragment ?? undefined;
    const summary = candidate.summary ?? candidate.sourceFragment ?? `Accepted ${candidate.nodeType ?? "concept"} candidate from Augment session ${session.id}.`;
    const isWikipediaClaim = wikipediaArticleMetadata && String(candidate.nodeType || "") === "claim";
    const mirroredText = normalizeText(candidate.summary || "") && normalizeText(candidate.summary || "") === normalizeText(candidate.sourceFragment || "");
    return {
      id: protocolId,
      type: candidate.nodeType ?? "concept",
      title: candidate.title,
      importance: 3,
      summary,
      content: isWikipediaClaim && mirroredText ? undefined : (sourceFragment || candidate.summary || undefined),
      created_at: candidate.createdAt,
      source_fragment: sourceFragment,
      extraction_evidence: candidate.evidence ?? undefined,
      relationships: []
    };
  });

  const unresolvedRelationships = accepted.filter(candidate => candidate.kind === "relationship" &&
    (candidate.fromCandidateId == null || candidate.toCandidateId == null ||
     !nodeIdMap.has(candidate.fromCandidateId) || !nodeIdMap.has(candidate.toCandidateId)))
    .map(candidate => ({ ...candidate, reason: "Endpoint missing, ambiguous, or not accepted for export" }));

  const relationships = accepted
    .filter(
      (candidate) =>
        candidate.kind === "relationship" &&
        candidate.fromCandidateId != null &&
        candidate.toCandidateId != null &&
        nodeIdMap.has(candidate.fromCandidateId) &&
        nodeIdMap.has(candidate.toCandidateId)
    )
    .map((candidate, index) => {
      const relationship: Record<string, unknown> = {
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
        metadata: { augment: { source_fragment: candidate.sourceFragment ?? undefined, extraction_evidence: candidate.evidence ?? undefined, review_status: candidate.status } },
        confidence: String(candidate.confidence)
      };
      return relationship;
    });

  if (wikipediaArticleMetadata?.url) {
    mainWikipediaSourceId = protocolNodeId(
      namespace,
      "source",
      `${wikipediaArticleMetadata.title || session.title || "Wikipedia Article"} - Wikipedia`,
      nodes.length
    );
    generatedCompanionNodes.push({
      id: mainWikipediaSourceId,
      type: "source",
      subtype: "website",
      title: `${wikipediaArticleMetadata.title || session.title || "Wikipedia Article"} - Wikipedia`,
      importance: 3,
      summary: `Wikipedia article source used for this intake session.`,
      author: "Wikipedia contributors",
      source_url: wikipediaArticleMetadata.url,
      rights_status: "external",
      created_at: new Date().toISOString(),
      relationships: []
    });
    for (const candidate of nodeCandidates) {
      const targetNodeId = candidate.id ? nodeIdMap.get(candidate.id) : "";
      if (!targetNodeId) continue;
      if (String(candidate.nodeType || "") === "claim") {
        generatedCompanionRelationships.push({
          id: protocolRelationshipId(namespace, "supports", mainWikipediaSourceId, targetNodeId, relationships.length + generatedCompanionRelationships.length),
          source: mainWikipediaSourceId,
          target: targetNodeId,
          type: "supports",
          asserted_at: candidate.createdAt,
          summary: "This accepted claim was extracted from the Wikipedia article used in this intake session.",
          confidence: "0.94"
        });
      }
    }
  }

  if (wikipediaArticleMetadata?.url) {
    let companionIndex = 0;
    for (const candidate of nodeCandidates) {
      if (!candidate.id || !candidate.nodeType) continue;
      if (["source", "media", "fragment", "relationship"].includes(String(candidate.nodeType))) continue;
      const linkedTitle = linkedTitleMap.get(normalizeText(candidate.title));
      if (!linkedTitle) continue;
      const targetNodeId = nodeIdMap.get(candidate.id);
      if (!targetNodeId) continue;
      const sourceTitle = `${linkedTitle} - Wikipedia`;
      const sourceId = protocolNodeId(namespace, "source", sourceTitle, nodes.length + companionIndex);
      const sourceUrl = buildWikipediaArticleUrl(wikipediaArticleMetadata.url, linkedTitle);
      generatedCompanionNodes.push({
        id: sourceId,
        type: "source",
        subtype: "website",
        title: sourceTitle,
        importance: 2,
        summary: `Wikipedia article documenting ${linkedTitle}.`,
        author: "Wikipedia contributors",
        source_url: sourceUrl || undefined,
        rights_status: "external",
        created_at: candidate.createdAt,
        relationships: []
      });
      generatedCompanionRelationships.push({
        id: protocolRelationshipId(namespace, "documents", sourceId, targetNodeId, relationships.length + generatedCompanionRelationships.length),
        source: sourceId,
        target: targetNodeId,
        type: "documents",
        asserted_at: candidate.createdAt,
        summary: `This Wikipedia source documents ${linkedTitle}.`,
        confidence: "0.92"
      });
      companionIndex += 1;
    }
  }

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

  // Keep full originating text addressable, including for cross-source retrieval.
  const intakeSourceId = `${namespace}:source/intake-text`;
  generatedCompanionNodes.push({id:intakeSourceId,type:"source",importance:3,title:session.title,content:session.sourceText || "",source_url:session.sourceUrl || undefined,summary:"Original extracted intake text",relationships:[]});
  for(const node of nodes) generatedCompanionRelationships.push({id:`${namespace}:rel/origin-${node.id.split("/").at(-1)}`,source:node.id,target:intakeSourceId,type:"derived_from",summary:"Extracted from this intake source"});

  if (includeIdentityLinks) {
    const all = await listAllCandidates();
    const acceptedNodes = new Map(all.filter(c=>c.kind==="node" && c.status==="accepted").map(c=>[c.id,c]));
    const links = all.filter(c=>isIdentitySuggestion(c) && c.status==="accepted" && acceptedNodes.has(c.fromCandidateId!) && acceptedNodes.has(c.toCandidateId!));
    const included = new Set([sessionId]);
    // Follow reviewed links in either direction, retaining distinct source namespaces.
    for (const id of included) for (const link of links) {
      const a=acceptedNodes.get(link.fromCandidateId!)!, b=acceptedNodes.get(link.toCandidateId!)!;
      if(a.sessionId===id)included.add(b.sessionId);
      if(b.sessionId===id)included.add(a.sessionId);
    }
    const sessions = new Map([[sessionId,session]]);
    for (const id of included) if(id!==sessionId) {
      const other=await getSession(id);if(!other)continue;sessions.set(id,other);
      const external=await buildAcceptedSessionEnvelope(id,false);
      generatedCompanionNodes.push(...external.nodes);
      generatedCompanionRelationships.push(...external.relationships);
    }
    for (const link of links) {
      const a=acceptedNodes.get(link.fromCandidateId!)!,b=acceptedNodes.get(link.toCandidateId!)!;
      if(!sessions.has(a.sessionId)||!sessions.has(b.sessionId))continue;
      const idFor=(c: typeof a)=>`${sessionNamespace(sessions.get(c.sessionId)!)}:record/candidate-${c.id}`;
      generatedCompanionRelationships.push({id:`${sessionNamespace(sessions.get(link.sessionId)!)}:rel/identity-${link.id}`,source:idFor(a),target:idFor(b),type:link.relationshipType,summary:link.reviewNote||link.summary,metadata:{augment:{review_status:"accepted",extraction_evidence:link.evidence,identity_review:true}}});
      const unresolvedIndex=unresolvedRelationships.findIndex(c=>c.id===link.id);
      if(unresolvedIndex>=0)unresolvedRelationships.splice(unresolvedIndex,1);
    }
  }
  const { validateSubstrateArtifacts } = await loadCoreValidate();
  const validation = validateSubstrateArtifacts({
    manifest,
    protocolNodes: [...nodes, ...generatedCompanionNodes],
    relationships: [...relationships, ...generatedCompanionRelationships]
  });

  return {
    format: "xananode.substrate-bundle@0.1.0",
    generated_at: new Date().toISOString(),
    manifest,
    counts: {
      nodes: nodes.length + generatedCompanionNodes.length,
      relationships: relationships.length + generatedCompanionRelationships.length
    },
    nodes: [...nodes, ...generatedCompanionNodes],
    relationships: [...relationships, ...generatedCompanionRelationships],
    unresolved_relationships: unresolvedRelationships,
    semantic_warnings: relationships.filter(r => r.source === r.target).map(r => ({
      relationship_id: r.id, code: "self_link_review", message: "Self-link requires semantic review; structural validity does not establish intent."
    })),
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
  sourceType: "text" | "url" | "pdf" | "epub" | "docx" | "github";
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
