import nlp from "compromise";
import type { AcceptedNodeSummary, ExtractedCandidate, SuggestedRelationship } from "./extractor";

/* ── String normalization & deduplication ───────────────────────────────── */

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/^[\s\u2018\u2019"'`.,;:!?()\[\]{}\-–—]+/, "")
    .replace(/[\s\u2018\u2019"'`.,;:!?()\[\]{}\-–—]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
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

export function extractCandidatesLocally(text: string): ExtractedCandidate[] {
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
    confidence = 0.7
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
      summary: undefined,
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
    addNode(s.slice(0, 80).trim(), "claim", s.slice(0, 200), 0.63);
  }

  const addedNodes = candidates.filter((c) => c.kind === "node");
  const seenRels = new Set<string>();

  for (const sentence of allSentences.slice(0, 3000)) {
    const inSentence = addedNodes.filter((n) =>
      sentence.toLowerCase().includes(normalize(n.title))
    );
    if (inSentence.length >= 2) {
      const from = inSentence[0];
      const to = inSentence[1];
      if (from.title === to.title) continue;
      const relKey = `${normalize(from.title)}→${normalize(to.title)}`;
      if (seenRels.has(relKey)) continue;
      seenRels.add(relKey);
      const relType = guessRelType(sentence, from, to);
      candidates.push({
        kind: "relationship",
        relationshipType: relType,
        title: `${from.title} ${relType.replace(/_/g, " ")} ${to.title}`.slice(0, 200),
        fromTitle: from.title,
        toTitle: to.title,
        confidence: 0.6,
      });
    }
  }

  return candidates;
}

export function suggestRelationshipsLocally(
  nodes: AcceptedNodeSummary[]
): SuggestedRelationship[] {
  const results: SuggestedRelationship[] = [];
  const seen = new Set<string>();

  const byType = new Map<string, AcceptedNodeSummary[]>();
  for (const node of nodes) {
    if (!byType.has(node.nodeType)) {
      byType.set(node.nodeType, []);
    }
    byType.get(node.nodeType)!.push(node);
  }

  const claims = byType.get("claim") ?? [];
  const concepts = byType.get("concept") ?? [];
  const people = byType.get("person") ?? [];
  const sources = byType.get("source") ?? [];
  const questions = byType.get("question") ?? [];
  const essays = byType.get("essay") ?? [];

  function add(
    from: AcceptedNodeSummary,
    to: AcceptedNodeSummary,
    relationshipType: string,
    summary: string,
    confidence = 0.72
  ) {
    if (from.id === to.id) return;
    const key = `${from.id}:${relationshipType}:${to.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push({
      fromId: from.id,
      toId: to.id,
      relationshipType,
      title: `${from.title} ${relationshipType.replace(/_/g, " ")} ${to.title}`.slice(0, 200),
      summary: summary.slice(0, 500),
      confidence,
    });
  }

  for (const question of questions) {
    const answerish = nodes.find((node) =>
      node.id !== question.id &&
      (node.nodeType === "claim" || node.nodeType === "essay" || node.nodeType === "concept")
    );
    if (answerish) {
      add(question, answerish, "questions", "This node appears to frame a question that the target helps answer or clarify.");
    }
  }

  for (const claim of claims) {
    const concept = concepts.find((node) =>
      normalize(claim.title).includes(normalize(node.title)) ||
      normalize(claim.summary ?? "").includes(normalize(node.title))
    );
    if (concept) {
      add(claim, concept, "defines", "The claim appears to define, frame, or sharpen the meaning of the connected concept.");
    }
    const source = sources.find((node) =>
      normalize(claim.summary ?? "").includes(normalize(node.title)) ||
      normalize(claim.title).includes(normalize(node.title))
    );
    if (source) {
      add(source, claim, "supports", "The source appears to act as evidence or documentation for the connected claim.");
    }
  }

  for (const person of people) {
    const authored = essays.find((node) =>
      normalize(node.summary ?? "").includes(normalize(person.title)) ||
      normalize(node.title).includes(normalize(person.title))
    ) ?? claims.find((node) =>
      normalize(node.summary ?? "").includes(normalize(person.title))
    );
    if (authored) {
      add(person, authored, "authored", "The person is likely the author, speaker, or originating voice for the connected record.", 0.68);
    }
  }

  for (const essay of essays) {
    const concept = concepts.find((node) =>
      normalize(essay.summary ?? "").includes(normalize(node.title)) ||
      normalize(essay.title).includes(normalize(node.title))
    );
    if (concept) {
      add(essay, concept, "explains", "The essay appears to elaborate, contextualize, or walk through the connected concept.");
    }
  }

  if (results.length === 0) {
    for (let i = 0; i < nodes.length - 1; i++) {
      const from = nodes[i];
      const to = nodes[i + 1];
      add(from, to, "related_to", "These nodes were accepted together in the same review session and appear worth comparing together.", 0.6);
      if (results.length >= 8) break;
    }
  }

  return results.slice(0, 20);
}
