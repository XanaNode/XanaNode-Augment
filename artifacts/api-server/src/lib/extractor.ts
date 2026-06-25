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
${text.slice(0, 40000)}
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

export function isWikipediaUrl(url: string): boolean {
  return /(?:^|\.)wikipedia\.org\/wiki\//i.test(url);
}

interface WikiPage {
  title?: string;
  missing?: string;
  extract?: string;
  links?: Array<{ title: string }>;
  categories?: Array<{ title: string }>;
}
interface WikiApiResponse {
  query?: { pages?: Record<string, WikiPage> };
}

const WIKI_META_PREFIXES = [
  "Wikipedia:", "Help:", "File:", "Template:", "Category:",
  "Special:", "Portal:", "Talk:", "User:", "WP:",
];

export async function fetchWikipediaText(url: string): Promise<string> {
  const match = url.match(/(?:([a-z]{2,3})\.)?wikipedia\.org\/wiki\/([^#?]+)/i);
  if (!match) throw new Error("Not a valid Wikipedia article URL");

  const lang = match[1] ?? "en";
  const rawTitle = decodeURIComponent(match[2]).replace(/_/g, " ");
  const apiBase = `https://${lang}.wikipedia.org/w/api.php`;

  const params = new URLSearchParams({
    action: "query",
    titles: rawTitle,
    prop: "extracts|links|categories",
    explaintext: "1",
    exsectionformat: "plain",
    pllimit: "500",
    cllimit: "150",
    format: "json",
    redirects: "1",
  });

  const resp = await fetch(`${apiBase}?${params}`, {
    headers: { "User-Agent": "XanaNodeAugment/1.0 (https://xananode.org)" },
    signal: AbortSignal.timeout(20000),
  });
  if (!resp.ok) throw new Error(`Wikipedia API error ${resp.status}`);

  const data = await resp.json() as WikiApiResponse;
  const pages = data.query?.pages ?? {};
  const page = Object.values(pages)[0];
  if (!page || "missing" in page) throw new Error(`Wikipedia article not found: ${rawTitle}`);

  const title = page.title ?? rawTitle;

  // Clean internal links — strip meta/maintenance pages
  const links = (page.links ?? [])
    .map((l) => l.title)
    .filter((t) => !WIKI_META_PREFIXES.some((p) => t.startsWith(p)));

  // Strip maintenance categories
  const HIDDEN_CAT_PREFIXES = [
    "Articles ", "CS1 ", "All ", "Pages ", "Webarchive ",
    "Use ", "Good articles", "Featured articles",
  ];
  const categories = (page.categories ?? [])
    .map((c) => c.title.replace(/^Category:/, ""))
    .filter((c) => !HIDDEN_CAT_PREFIXES.some((p) => c.startsWith(p)));

  const parts: string[] = [
    `Wikipedia Article: ${title}`,
    `URL: ${url}`,
  ];
  if (categories.length > 0) {
    parts.push(`Categories: ${categories.slice(0, 25).join(" | ")}`);
  }
  parts.push("", "=== Article Text ===", (page.extract ?? "").slice(0, 200_000));

  if (links.length > 0) {
    parts.push("", "=== Related Articles (Wikipedia Internal Links) ===");
    parts.push(links.slice(0, 300).join("\n"));
  }

  const combined = parts.join("\n");
  logger.info(
    { title, lang, chars: combined.length, links: links.length, cats: categories.length },
    "Wikipedia article fetched via API"
  );
  return combined.slice(0, 400_000);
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

  return text.slice(0, 200_000);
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
  return text.slice(0, 300_000);
}

const DOC_EXTS = new Set([".md", ".txt", ".rst", ".adoc", ".mdx"]);
const CODE_EXTS = new Set([".js", ".ts", ".jsx", ".tsx", ".py", ".go", ".rs", ".java", ".c", ".cpp", ".h", ".rb", ".php", ".swift", ".kt", ".cs", ".ex", ".exs", ".elm"]);
const CONFIG_NAMES = new Set(["package.json", "openapi.yaml", "openapi.json", "pyproject.toml", "cargo.toml", "go.mod", "gemfile", "requirements.txt"]);
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "vendor", "__pycache__", ".next", "coverage", ".turbo", "target", "out", ".cache"]);

const TOTAL_BUDGET = 400_000;
const FILE_BUDGET = 10_000;
const MAX_FILES = 100;

function filePriority(path: string): number {
  const basename = path.split("/").pop()!.toLowerCase();
  const ext = basename.includes(".") ? `.${basename.split(".").pop()!}` : "";
  if (basename === "readme.md") return 0;
  if (DOC_EXTS.has(ext)) return 1;
  if (CONFIG_NAMES.has(basename)) return 2;
  if (CODE_EXTS.has(ext)) return 3;
  return 99;
}

export async function fetchGithubText(repoUrl: string): Promise<string> {
  const match = repoUrl.match(/github\.com\/([^/]+)\/([^/?#]+)/);
  if (!match) {
    throw new Error("Not a valid GitHub repository URL (expected github.com/owner/repo)");
  }
  const [, owner, rawRepo] = match;
  const repo = rawRepo.replace(/\.git$/, "");
  const apiBase = `https://api.github.com/repos/${owner}/${repo}`;
  const headers: Record<string, string> = {
    "User-Agent": "XanaNodeAugment/1.0",
    Accept: "application/vnd.github.v3+json",
  };

  // 1. Repo metadata + default branch
  const infoRes = await fetch(apiBase, { headers, signal: AbortSignal.timeout(10000) });
  if (!infoRes.ok) {
    throw new Error(`GitHub API error ${infoRes.status}: repository not found or not accessible`);
  }
  const info = await infoRes.json() as {
    full_name: string; description?: string; language?: string;
    topics?: string[]; default_branch: string;
  };

  const parts: string[] = [
    `Repository: ${info.full_name}\nDescription: ${info.description ?? "(none)"}\nLanguage: ${info.language ?? "(unknown)"}\nTopics: ${(info.topics ?? []).join(", ") || "(none)"}`,
  ];

  // 2. Full recursive file tree (one API call)
  const branch = info.default_branch || "main";
  const treeRes = await fetch(`${apiBase}/git/trees/${branch}?recursive=1`, {
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (!treeRes.ok) {
    throw new Error(`GitHub tree API error ${treeRes.status}`);
  }
  const treeData = await treeRes.json() as {
    tree: Array<{ path: string; type: string; size?: number }>;
    truncated?: boolean;
  };

  if (treeData.truncated) {
    logger.warn({ owner, repo }, "GitHub tree was truncated (very large repo)");
  }

  // 3. Filter to meaningful, reasonably-sized files
  const candidates = (treeData.tree ?? [])
    .filter((f) => {
      if (f.type !== "blob" || !f.path) return false;
      if (f.size && f.size > 150_000) return false;
      const segments = f.path.split("/");
      if (segments.some((s) => SKIP_DIRS.has(s.toLowerCase()))) return false;
      const basename = segments.pop()!.toLowerCase();
      const ext = basename.includes(".") ? `.${basename.split(".").pop()!}` : "";
      return DOC_EXTS.has(ext) || CODE_EXTS.has(ext) || CONFIG_NAMES.has(basename);
    })
    .sort((a, b) => filePriority(a.path) - filePriority(b.path) || (a.size ?? 0) - (b.size ?? 0))
    .slice(0, MAX_FILES);

  // 4. Fetch each file from raw.githubusercontent.com (no rate-limit hit)
  const rawBase = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}`;
  let totalChars = parts[0].length;

  const fetches = candidates.map(async (file) => {
    try {
      const res = await fetch(`${rawBase}/${file.path}`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return null;
      const text = await res.text();
      return `\n\n--- ${file.path} ---\n${text.slice(0, FILE_BUDGET)}`;
    } catch {
      return null;
    }
  });

  const results = await Promise.all(fetches);
  for (const section of results) {
    if (!section) continue;
    if (totalChars + section.length > TOTAL_BUDGET) break;
    parts.push(section);
    totalChars += section.length;
  }

  const combined = parts.join("\n");
  logger.info(
    { owner, repo, branch, fileCount: candidates.length, chars: combined.length, truncated: treeData.truncated },
    "GitHub repo fetched"
  );
  return combined.slice(0, TOTAL_BUDGET);
}
