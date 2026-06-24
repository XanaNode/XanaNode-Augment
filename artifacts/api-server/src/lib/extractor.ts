import { anthropic } from "@workspace/integrations-anthropic-ai";
import { logger } from "./logger";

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

export async function extractCandidatesFromText(
  text: string
): Promise<ExtractedCandidate[]> {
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
    const message = await anthropic.messages.create({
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
