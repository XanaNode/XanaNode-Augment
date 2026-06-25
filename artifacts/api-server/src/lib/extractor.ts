import { anthropic } from "@workspace/integrations-anthropic-ai";
import Anthropic from "@anthropic-ai/sdk";
import { logger } from "./logger";
import pdfParse from "pdf-parse";

export interface ExtractedCandidate {
  kind: "node" | "relationship";
  nodeType?: string;
  relationshipType?: string;
  title: string;
  summary?: string;
  sourceFragment?: string;
  confidence: number;
  fromTitle?: string;
  toTitle?: string;
}

const NODE_TYPES = [
  "concept",
  "claim",
  "person",
  "question",
  "source",
  "fragment",
  "knowledge_gap",
  "hypothesis",
  "observation",
  "event",
  "place",
  "organization",
  "technology",
  "essay",
  "trail",
];

const RELATIONSHIP_TYPES = [
  "influences",
  "contradicts",
  "supports",
  "cites",
  "defines",
  "explains",
  "questions",
  "authored",
  "mentions",
  "related_to",
  "responds_to",
  "extends",
  "parallel_to",
];

function makeClient(apiKey?: string) {
  if (apiKey) {
    return new Anthropic({ apiKey, baseURL: "https://api.anthropic.com" });
  }
  return anthropic;
}

export async function extractCandidatesFromText(
  text: string,
  apiKey?: string
): Promise<ExtractedCandidate[]> {
  const client = makeClient(apiKey);
  const prompt = `You are a XanaNode knowledge extraction assistant. Your task is to analyze the provided source text and extract structured knowledge candidates compatible with the XanaNode protocol.

XanaNode is a protocol for independently authored knowledge substrates that preserve relationships, provenance, lineage, disagreement, and addressable fragments.

Extract the following types of nodes:
- concept: A key idea, term, or conceptual entity discussed in the text
- claim: An assertion, argument, or position made or implied by the text
- person: A named person mentioned or whose ideas are discussed
- question: An open question raised by or implicit in the text
- source: A reference to another source, document, or work
- fragment: A significant quote or textual fragment worth preserving
- knowledge_gap: Something the text acknowledges is unknown or uncertain
- hypothesis: A speculative idea proposed in the text
- observation: An empirical observation described in the text
- event: A historical or described event
- place: A location mentioned in the text
- organization: An institution, organization, or group mentioned
- technology: A technology, tool, or system discussed
- essay: A distinct argument or essay-level idea in the text
- trail: A thematic thread or path through ideas in the text

Also extract relationships between nodes you've identified:
- influences, contradicts, supports, cites, defines, explains, questions, authored, mentions, related_to, responds_to, extends, parallel_to

IMPORTANT INSTRUCTIONS:
1. Extract 15-30 candidate nodes (mix of types based on content richness)
2. Extract 5-15 candidate relationships linking the nodes you found
3. For each node, include a short sourceFragment (direct quote from the text, under 200 chars) if possible
4. Confidence should reflect how clearly the node is present in the text (0.6-1.0)
5. Keep titles concise (under 80 chars)
6. Summaries should be 1-2 sentences describing the node

Return ONLY a JSON array. No markdown, no explanation. Each item must have these fields:
{
  "kind": "node" or "relationship",
  "nodeType": one of the node types (for nodes only),
  "relationshipType": one of the relationship types (for relationships only),
  "title": string,
  "summary": string or null,
  "sourceFragment": string or null (direct quote from source text),
  "confidence": number between 0 and 1,
  "fromTitle": string (for relationships - the title of the source node),
  "toTitle": string (for relationships - the title of the target node)
}

Source text to analyze:
---
${text.slice(0, 12000)}
---`;

  try {
    const message = await client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 8192,
      messages: [{ role: "user", content: prompt }],
    });

    const block = message.content[0];
    if (block.type !== "text") {
      throw new Error("Unexpected response type from Claude");
    }

    const raw = block.text.trim();
    const jsonStart = raw.indexOf("[");
    const jsonEnd = raw.lastIndexOf("]");
    if (jsonStart === -1 || jsonEnd === -1) {
      throw new Error("No JSON array found in response");
    }

    const parsed = JSON.parse(raw.slice(jsonStart, jsonEnd + 1));
    if (!Array.isArray(parsed)) {
      throw new Error("Response is not an array");
    }

    const candidates: ExtractedCandidate[] = parsed
      .filter((item: ExtractedCandidate) => {
        if (!item.kind || !item.title) return false;
        if (item.kind === "node" && !NODE_TYPES.includes(item.nodeType ?? ""))
          return false;
        if (
          item.kind === "relationship" &&
          !RELATIONSHIP_TYPES.includes(item.relationshipType ?? "")
        )
          return false;
        return true;
      })
      .map((item: ExtractedCandidate) => ({
        kind: item.kind,
        nodeType: item.kind === "node" ? item.nodeType : undefined,
        relationshipType:
          item.kind === "relationship" ? item.relationshipType : undefined,
        title: String(item.title).slice(0, 200),
        summary: item.summary ? String(item.summary).slice(0, 500) : undefined,
        sourceFragment: item.sourceFragment
          ? String(item.sourceFragment).slice(0, 300)
          : undefined,
        confidence: Math.min(1, Math.max(0, Number(item.confidence) || 0.7)),
        fromTitle: item.fromTitle,
        toTitle: item.toTitle,
      }));

    logger.info({ count: candidates.length }, "Extraction complete");
    return candidates;
  } catch (err) {
    logger.error({ err }, "Extraction failed");
    throw err;
  }
}

export async function fetchUrlText(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (compatible; XanaNodeAugment/1.0; +https://xananode.org)",
      Accept: "text/html,text/plain",
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch URL: ${response.status} ${response.statusText}`);
  }

  const html = await response.text();
  const text = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return text.slice(0, 15000);
}

export interface AcceptedNodeSummary {
  id: number;
  title: string;
  nodeType: string;
  summary: string | null;
}

export interface SuggestedRelationship {
  fromId: number;
  toId: number;
  relationshipType: string;
  title: string;
  summary: string;
  confidence: number;
}

export async function suggestRelationshipsForNodes(
  nodes: AcceptedNodeSummary[],
  apiKey?: string
): Promise<SuggestedRelationship[]> {
  const client = makeClient(apiKey);
  if (nodes.length < 2) return [];

  const nodeList = nodes
    .map((n, i) => `${i + 1}. "${n.title}" (${n.nodeType})${n.summary ? ` — ${n.summary}` : ""}`)
    .join("\n");

  const prompt = `You are a XanaNode knowledge graph assistant. Given a set of accepted knowledge nodes extracted from a document, your job is to identify the most meaningful semantic relationships between them.

These are the accepted nodes:
${nodeList}

Identify semantic relationships between these nodes. Focus on relationships that are:
- Substantively meaningful (not just "related_to" unless truly the best fit)
- Supported by what you know about the concepts
- Varied — use the full vocabulary of relationship types

Relationship types available:
influences, contradicts, supports, cites, defines, explains, questions, authored, mentions, related_to, responds_to, extends, parallel_to

For each relationship:
- fromTitle: EXACT title of the source node (must match one of the node titles above)
- toTitle: EXACT title of the target node (must match one of the node titles above)
- relationshipType: one of the types listed above
- title: short phrase naming the relationship (e.g. "Bush influences Nelson")
- summary: 1–2 sentences explaining why this relationship holds
- confidence: 0.6–1.0

Rules:
1. Suggest 8–20 relationships — aim for depth and variety
2. Do not create relationships between a node and itself
3. Each node should appear in at least one relationship
4. Prefer specific types (influences, defines, contradicts) over generic (related_to)
5. fromTitle and toTitle must be EXACT matches to the node titles

Return ONLY a JSON array. No markdown, no explanation.`;

  const message = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 4096,
    messages: [{ role: "user", content: prompt }],
  });

  const block = message.content[0];
  if (block.type !== "text") throw new Error("Unexpected response type");

  const raw = block.text.trim();
  const jsonStart = raw.indexOf("[");
  const jsonEnd = raw.lastIndexOf("]");
  if (jsonStart === -1 || jsonEnd === -1) throw new Error("No JSON array in response");

  const parsed = JSON.parse(raw.slice(jsonStart, jsonEnd + 1));
  if (!Array.isArray(parsed)) throw new Error("Response is not an array");

  const titleToId = new Map(nodes.map((n) => [n.title, n.id]));

  const results: SuggestedRelationship[] = [];
  for (const item of parsed) {
    if (!item.fromTitle || !item.toTitle || !item.relationshipType) continue;
    if (!RELATIONSHIP_TYPES.includes(item.relationshipType)) continue;
    const fromId = titleToId.get(item.fromTitle);
    const toId = titleToId.get(item.toTitle);
    if (!fromId || !toId || fromId === toId) continue;
    results.push({
      fromId,
      toId,
      relationshipType: item.relationshipType,
      title: String(item.title || `${item.fromTitle} ${item.relationshipType} ${item.toTitle}`).slice(0, 200),
      summary: String(item.summary || "").slice(0, 500),
      confidence: Math.min(1, Math.max(0, Number(item.confidence) || 0.75)),
    });
  }

  logger.info({ count: results.length }, "Relationship suggestion complete");
  return results;
}

export async function parsePdfText(base64: string): Promise<string> {
  const buffer = Buffer.from(base64, "base64");
  const data = await pdfParse(buffer);
  const text = data.text.replace(/\s+/g, " ").trim();
  logger.info({ pages: data.numpages, chars: text.length }, "PDF parsed");
  return text.slice(0, 15000);
}

export async function fetchGithubText(repoUrl: string): Promise<string> {
  const match = repoUrl.match(/github\.com\/([^/]+)\/([^/?#]+)/);
  if (!match) {
    throw new Error("Not a valid GitHub repository URL (expected github.com/owner/repo)");
  }
  const [, owner, repo] = match;
  const apiBase = `https://api.github.com/repos/${owner}/${repo}`;
  const headers: Record<string, string> = {
    "User-Agent": "XanaNodeAugment/1.0",
    Accept: "application/vnd.github.v3+json",
  };

  const parts: string[] = [];

  const [infoRes, readmeRes] = await Promise.all([
    fetch(apiBase, { headers, signal: AbortSignal.timeout(10000) }),
    fetch(`${apiBase}/readme`, { headers, signal: AbortSignal.timeout(10000) }),
  ]);

  if (infoRes.ok) {
    const info = await infoRes.json() as { full_name: string; description?: string; language?: string; topics?: string[] };
    parts.push(
      `Repository: ${info.full_name}\nDescription: ${info.description ?? "(none)"}\nLanguage: ${info.language ?? "(unknown)"}\nTopics: ${(info.topics ?? []).join(", ") || "(none)"}`
    );
  } else {
    throw new Error(`GitHub API error ${infoRes.status}: repository not found or not accessible`);
  }

  if (readmeRes.ok) {
    const readme = await readmeRes.json() as { content: string };
    const readmeText = Buffer.from(readme.content, "base64").toString("utf-8");
    parts.push(`\nREADME:\n${readmeText.slice(0, 8000)}`);
  }

  const contentsRes = await fetch(`${apiBase}/contents`, { headers, signal: AbortSignal.timeout(10000) });
  if (contentsRes.ok) {
    const contents = await contentsRes.json() as Array<{ type: string; name: string; url: string; download_url?: string }>;
    if (Array.isArray(contents)) {
      const mdFiles = contents
        .filter(f => f.type === "file" && f.name.toLowerCase().endsWith(".md") && f.name.toLowerCase() !== "readme.md")
        .slice(0, 3);

      for (const file of mdFiles) {
        if (!file.download_url) continue;
        const fileRes = await fetch(file.download_url, { headers, signal: AbortSignal.timeout(8000) });
        if (fileRes.ok) {
          const fileText = await fileRes.text();
          parts.push(`\n${file.name}:\n${fileText.slice(0, 3000)}`);
        }
      }
    }
  }

  const combined = parts.join("\n\n");
  logger.info({ owner, repo, chars: combined.length }, "GitHub repo fetched");
  return combined.slice(0, 15000);
}
