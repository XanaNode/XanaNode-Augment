import { suggestContextRelationships } from "./context-relationships";
import nlp from "compromise";
import type { AcceptedNodeSummary, ExtractedCandidate, SuggestedRelationship } from "./extractor";

interface LocalExtractionOptions {
  sourceKind?: "generic" | "wikipedia-article" | "wikipedia-file";
  sourceTitle?: string;
  linkedTitles?: string[];
}

/* ── String normalization & deduplication ───────────────────────────────── */

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/^[\s\u2018\u2019"'`.,;:!?()\[\]{}\-–—]+/, "")
    .replace(/[\s\u2018\u2019"'`.,;:!?()\[\]{}\-–—]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCasePhrase(value: string): string {
  return String(value || "")
    .trim()
    .split(/\s+/)
    .map((word) => word ? word.charAt(0).toUpperCase() + word.slice(1) : word)
    .join(" ");
}

const CLAIM_LABEL_STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "because", "before", "between",
  "by", "for", "from", "had", "has", "have", "he", "her", "his", "if", "in",
  "into", "is", "it", "its", "made", "making", "needed", "of", "on", "or",
  "other", "she", "so", "that", "the", "their", "them", "therefore", "they",
  "this", "to", "was", "were", "while", "who", "with", "would", "you"
]);

function extractQuotedPhrase(text: string): string {
  const match = String(text || "").match(/[“"]([^”"]{3,90})[”"]/);
  return match?.[1]?.trim() || "";
}

function deriveClaimLabel(sentence: string, options: LocalExtractionOptions = {}): string {
  const clean = String(sentence || "").replace(/\s+/g, " ").trim();
  if (!clean) return options.sourceTitle ? titleCasePhrase(options.sourceTitle) : "Imported statement";

  const quoted = extractQuotedPhrase(clean);
  if (quoted) return titleCasePhrase(quoted);

  const linkedHits = (options.linkedTitles || []).filter((title) => {
    const normalizedTitle = normalize(title);
    const normalizedSource = normalize(options.sourceTitle || "");
    return normalizedTitle
      && normalizedTitle !== normalizedSource
      && normalize(clean).includes(normalizedTitle);
  });
  if (linkedHits.length) {
    return titleCasePhrase(linkedHits.sort((a, b) => b.length - a.length)[0]);
  }

  const doc = nlp(clean);
  const phrasePools = [
    doc.people().out("array"),
    doc.organizations().out("array"),
    doc.places().out("array"),
    doc.topics().out("array"),
    doc.nouns().out("array")
  ];

  const candidatePhrases = dedupeStrings(
    phrasePools.flat().map((value) => String(value || "").trim()).filter(Boolean)
  ).filter((phrase) => {
    const normalizedPhrase = normalize(phrase);
    if (!normalizedPhrase) return false;
    if (normalizedPhrase === normalize(options.sourceTitle || "")) return false;
    if (normalizedPhrase.length < 4) return false;
    if (CLAIM_LABEL_STOPWORDS.has(normalizedPhrase)) return false;
    return true;
  });

  const pickedPhrase = candidatePhrases
    .slice()
    .sort((a, b) => {
      const aWords = a.split(/\s+/).length;
      const bWords = b.split(/\s+/).length;
      const aScore = (aWords >= 1 && aWords <= 4 ? 10 : 0) + Math.min(a.length, 40);
      const bScore = (bWords >= 1 && bWords <= 4 ? 10 : 0) + Math.min(b.length, 40);
      return bScore - aScore;
    })[0];
  if (pickedPhrase) return titleCasePhrase(pickedPhrase);

  const fallbackWords = clean
    .replace(/[“”"'.;,!?()[\]{}]/g, " ")
    .split(/\s+/)
    .map((word) => word.toLowerCase())
    .filter((word) => word && !CLAIM_LABEL_STOPWORDS.has(word))
    .slice(0, 4);
  if (fallbackWords.length) return titleCasePhrase(fallbackWords.join(" "));

  return options.sourceTitle ? titleCasePhrase(options.sourceTitle) : titleCasePhrase(clean.slice(0, 48));
}

function tokenSet(s: string): Set<string> {
  return new Set(normalize(s).split(/\s+/).filter((t) => t.length > 1));
}

function jaccardSimilarity(a: string, b: string): number {
  const sa = tokenSet(a);
  const sb = tokenSet(b);
  let intersection = 0;
  for (const t of sa) if (sb.has(t)) intersection++;
  const union = sa.size + sb.size - intersection;
  return union === 0 ? 1 : intersection / union;
}

function pickCanonical(candidates: string[]): string {
  return candidates.slice().sort((a, b) => {
    const punctA = (a.match(/[^a-zA-Z0-9\s]/g) || []).length;
    const punctB = (b.match(/[^a-zA-Z0-9\s]/g) || []).length;
    if (punctA !== punctB) return punctA - punctB;
    return a.length - b.length;
  })[0];
}

function dedupeStrings(arr: string[]): string[] {
  const byNorm = new Map<string, string[]>();
  for (const raw of arr) {
    const key = normalize(raw);
    if (!key || key.length < 2) continue;
    if (!byNorm.has(key)) byNorm.set(key, []);
    byNorm.get(key)!.push(raw);
  }

  const canonicals: string[] = [];
  for (const [, group] of byNorm) {
    canonicals.push(pickCanonical(group));
  }

  const merged: string[] = [];
  const used = new Set<number>();
  for (let i = 0; i < canonicals.length; i++) {
    if (used.has(i)) continue;
    const ni = normalize(canonicals[i]);
    let kept = canonicals[i];
    for (let j = i + 1; j < canonicals.length; j++) {
      if (used.has(j)) continue;
      const nj = normalize(canonicals[j]);
      const isSubstr = ni.includes(nj) || nj.includes(ni);
      const lenDiff = Math.abs(ni.length - nj.length);
      if ((isSubstr && lenDiff < 25) || jaccardSimilarity(ni, nj) >= 0.75) {
        used.add(j);
        kept = pickCanonical([kept, canonicals[j]]);
      }
    }
    merged.push(kept);
  }
  return merged;
}

/* ── Guard: possessives ─────────────────────────────────────────────────── */

/**
 * Reject spans that are possessive phrases ("Nelson's", "van Dam's group").
 * These are references *to* an entity, not the entity itself.
 */
function isPossessive(text: string): boolean {
  return /\u2019s\b|'s\b/.test(text) || /\bs'\s/.test(text);
}

/* ── Guard: comma-separated lists ──────────────────────────────────────── */

/**
 * Compromise sometimes wraps a run of entities in one span.
 * Three or more comma-delimited segments → not a single entity.
 */
function isCommaSeparatedList(text: string): boolean {
  return text.split(",").filter((p) => p.trim().length > 0).length >= 3;
}

/* ── Guard: slash-delimited book/film titles ────────────────────────────── */

/**
 * "Computer Lib/Dream Machines" — a slash mid-title is not an org name pattern.
 */
function isSlashTitle(text: string): boolean {
  return /\w\/\w/.test(text);
}

/* ── Guard: academic degree tokens ─────────────────────────────────────── */

const DEGREE_TOKENS = new Set([
  "phd", "ph.d", "ph.d.", "m.a", "m.a.", "b.a", "b.a.",
  "m.s", "m.s.", "ba", "ma", "mba", "md", "jd", "llb", "bsc", "msc",
]);

function isAcademicDegree(text: string): boolean {
  const lower = normalize(text);
  return DEGREE_TOKENS.has(lower);
}

/* ── Guard: non-geographic place noise ──────────────────────────────────── */

/**
 * Words that appear in "place" extractions but signal events, awards, or other
 * non-geographic things that compromise mis-tags as locations.
 */
const NON_PLACE_WORDS = [
  "award", "memorial", "prize", "conference", "summit", "symposium",
  "museum", "gallery", "institute", "department", "school",
  "press", "magazine", "journal", "corporation", "company", "inc",
];

function isNonGeographicPlace(text: string): boolean {
  // Starts with a quotation mark → fragment of a title, not a place
  if (/^["'\u201c\u2018]/.test(text)) return true;
  const lower = text.toLowerCase();
  return NON_PLACE_WORDS.some((w) => lower.includes(w));
}

/* ── POS-based span validator ───────────────────────────────────────────── */

function posIsValid(text: string, mustBeProper = false): boolean {
  if (!text.trim() || text.length < 2) return false;
  const doc = nlp(text);
  if (doc.has("#Verb")) return false;
  if (doc.has("#Preposition")) return false;
  if (doc.has("#Conjunction")) return false;
  if (doc.has("#Determiner") && !doc.has("#ProperNoun")) return false;
  if (mustBeProper && !doc.has("#ProperNoun")) return false;
  return true;
}

/* ── Person-name specific cleanup ───────────────────────────────────────── */

function looksCapitalized(word: string): boolean {
  return /^[A-Z][a-z]/.test(word);
}

/**
 * Validate and optionally split a raw person span.
 *
 * Rules applied here (in addition to upstream posIsValid):
 * - Possessives dropped before this point via isPossessive()
 * - Single-word names: must be ≥ 5 chars to avoid bare first names ("Ted",
 *   "Gary", "Ito") while still allowing distinctive single names when they
 *   genuinely appear alone. Single-word names that are only uppercase
 *   initials/acronyms are dropped.
 * - 4-word spans where every word is Capitalized → split into two 2-word names.
 * - > 4 words → drop (unlikely to be a single person name).
 */
function splitPersonSpan(raw: string): string[] {
  const words = raw.trim().split(/\s+/);

  if (words.length > 4) return [];

  if (words.length === 4 && words.every(looksCapitalized)) {
    return [`${words[0]} ${words[1]}`, `${words[2]} ${words[3]}`];
  }

  // Single-word person: require ≥ 5 chars, must start with a capital followed
  // by at least one lower-case letter (filters acronyms like "IBM" or "PhD").
  if (words.length === 1) {
    const w = words[0];
    if (w.length < 5) return [];
    if (!/^[A-Z][a-z]/.test(w)) return [];
  }

  return [raw.trim()];
}

/* ── Relationship type guesser ──────────────────────────────────────────── */

function guessRelType(
  sentence: string,
  from: ExtractedCandidate,
  to: ExtractedCandidate
): string {
  const s = sentence.toLowerCase();
  if (/wrote|authored|published|created/.test(s)) return "authored";
  if (/cites|cited|references|referenced/.test(s)) return "cites";
  if (/quotes|quoted|quote from|according to/.test(s)) return "quotes";
  if (/defines|definition|means|is defined/.test(s)) return "defines";
  if (/supports|confirms|validates|corroborates/.test(s)) return "supports";
  if (/contradicts|refutes|disagrees|opposes/.test(s)) return "contradicts";
  if (/explains|describes|illustrates|clarifies/.test(s)) return "explains";
  if (/influences|inspires|motivated|shaped/.test(s)) return "influences";
  if (/questions|challenges|doubts/.test(s)) return "questions";
  if (/extends|builds on|expands/.test(s)) return "extends";
  if (/introduced|first presented|first described|debuted/.test(s)) return "introduced";
  if (/presented|gave a talk|showed|demonstrated/.test(s)) return "presented";
  if (/contains|includes|consists of|composed of/.test(s)) return "contains";
  if (from.nodeType === "person" && to.nodeType === "claim") return "authored";
  if (from.nodeType === "person" && to.nodeType === "organization") return "participated_in";
  if (from.nodeType === "person" && to.nodeType === "source") return "authored";
  if (from.nodeType === "source") return "documents";
  if (to.nodeType === "source") return "derived_from";
  if (from.nodeType === "claim" && to.nodeType === "concept") return "defines";
  if (from.nodeType === "question" && (to.nodeType === "claim" || to.nodeType === "response" || to.nodeType === "essay")) return "questions";
  if (from.nodeType === "essay" && to.nodeType === "concept") return "explains";
  if (from.nodeType === "organization" && (to.nodeType === "concept" || to.nodeType === "claim")) return "discusses";
  return "related_to";
}

/* ── Chunk-level NLP ────────────────────────────────────────────────────── */

const CHUNK_SIZE = 80_000;
const MAX_CHUNKS = 5;

function runNlpOnChunk(chunk: string) {
  const doc = nlp(chunk);

  const people = (doc.people().json() as Array<{ text: string }>)
    .map((p) => p.text)
    .filter((t) => posIsValid(t, true))
    .filter((t) => !isPossessive(t))
    .filter((t) => !isAcademicDegree(t));

  const places = (doc.places().json() as Array<{ text: string }>)
    .map((p) => p.text)
    .filter((t) => posIsValid(t, true))
    .filter((t) => !isPossessive(t))
    .filter((t) => !isNonGeographicPlace(t));

  const orgs = (doc.organizations().json() as Array<{ text: string }>)
    .map((o) => o.text)
    .filter((t) => posIsValid(t, true))
    .filter((t) => !isPossessive(t))
    .filter((t) => !isCommaSeparatedList(t))
    .filter((t) => !isSlashTitle(t));

  const topics = (doc.topics().json() as Array<{ text: string }>)
    .map((t) => t.text)
    .filter((t) => posIsValid(t, false))
    .filter((t) => !isPossessive(t));

  const nouns = (doc.nouns().json() as Array<{ text: string }>)
    .map((n) => n.text)
    .filter((n) => {
      if (n.split(" ").length < 2 || n.length <= 6) return false;
      return posIsValid(n, false);
    });

  const sentences = (doc.sentences().json() as Array<{ text: string }>).map((s) => s.text);

  return { people, places, orgs, topics, nouns, sentences };
}

/* ── Main extractor ─────────────────────────────────────────────────────── */

export function extractCandidatesLocally(text: string, options: LocalExtractionOptions = {}): ExtractedCandidate[] {
  const chunks: string[] = [];
  for (let i = 0; i < Math.min(text.length, CHUNK_SIZE * MAX_CHUNKS); i += CHUNK_SIZE) {
    chunks.push(text.slice(i, i + CHUNK_SIZE));
  }

  const allPeople: string[] = [];
  const allPlaces: string[] = [];
  const allOrgs: string[] = [];
  const allTopics: string[] = [];
  const allNouns: string[] = [];
  const allSentences: string[] = [];

  for (const chunk of chunks) {
    const r = runNlpOnChunk(chunk);
    allPeople.push(...r.people);
    allPlaces.push(...r.places);
    allOrgs.push(...r.orgs);
    allTopics.push(...r.topics);
    allNouns.push(...r.nouns);
    allSentences.push(...r.sentences);
  }

  const candidates: ExtractedCandidate[] = [];
  const seenNorm = new Set<string>();

  function addNode(
    title: string,
    nodeType: string,
    sourceFragment?: string,
    confidence = 0.7,
    summary?: string
  ) {
    const clean = title.trim();
    const key = normalize(clean);
    if (!key || key.length < 3 || clean.length > 120) return;
    if (seenNorm.has(key)) return;
    seenNorm.add(key);
    candidates.push({
      kind: "node",
      nodeType,
      title: clean,
      summary: summary || undefined,
      sourceFragment,
      confidence,
    });
  }

  // Expand any glued-together person spans, then dedupe
  const expandedPeople: string[] = [];
  for (const raw of allPeople) {
    for (const name of splitPersonSpan(raw)) expandedPeople.push(name);
  }
  const dedupedPeople = dedupeStrings(expandedPeople);
  const dedupedPlaces = dedupeStrings(allPlaces);
  const dedupedOrgs = dedupeStrings(allOrgs);

  for (const p of dedupedPeople.slice(0, 60)) addNode(p, "person", undefined, 0.85);
  for (const p of dedupedPlaces.slice(0, 25)) addNode(p, "place", undefined, 0.82);
  for (const o of dedupedOrgs.slice(0, 25)) addNode(o, "organization", undefined, 0.82);

  // Build a normalised set of everything already emitted as person/place/org.
  // Concepts and topics that duplicate these are noise — skip them.
  const higherTypeNorms = new Set<string>([
    ...dedupedPeople,
    ...dedupedPlaces,
    ...dedupedOrgs,
  ].map(normalize));

  const filteredTopics = dedupeStrings(allTopics).filter(
    (t) => !higherTypeNorms.has(normalize(t))
  );
  const filteredNouns = dedupeStrings(allNouns).filter(
    (n) => !higherTypeNorms.has(normalize(n))
  );

  for (const t of filteredTopics.slice(0, 50)) addNode(t, "concept", undefined, 0.72);
  for (const n of filteredNouns.slice(0, 30)) addNode(n, "concept", undefined, 0.65);

  const questionSentences = allSentences.filter((s) => s.includes("?"));
  for (const q of dedupeStrings(questionSentences).slice(0, 20)) {
    addNode(q.slice(0, 80).trim(), "question", q.slice(0, 200), 0.75);
  }

  const declaratives = allSentences.filter(
    (s) => !s.includes("?") && s.length > 40 && s.length < 200
  );
  for (const s of dedupeStrings(declaratives).slice(0, 25)) {
    const claimSentence = s.slice(0, 200).trim();
    const claimTitle = options.sourceKind === "wikipedia-article"
      ? `Wikipedia Claim - ${deriveClaimLabel(claimSentence, options)}`.slice(0, 120)
      : claimSentence.slice(0, 80).trim();
    const claimSummary = options.sourceKind === "wikipedia-article"
      ? claimSentence
      : undefined;
    addNode(claimTitle, "claim", claimSentence, 0.63, claimSummary);
  }

  const addedNodes = candidates.filter((c) => c.kind === "node");
  const summaries = addedNodes.map((node, id) => ({id, title:node.title, nodeType:node.nodeType!, summary:node.summary || null}));
  for (const rel of suggestContextRelationships(summaries, text)) candidates.push({kind:"relationship",relationshipType:rel.relationshipType,title:rel.title,fromTitle:addedNodes[rel.fromId].title,toTitle:addedNodes[rel.toId].title,confidence:rel.confidence,summary:rel.summary,sourceFragment:rel.sourceFragment,evidence:rel.evidence});

  return candidates;
}

export function suggestRelationshipsLocally(nodes: AcceptedNodeSummary[], source = ""): SuggestedRelationship[] {
  return suggestContextRelationships(nodes, source);
}
