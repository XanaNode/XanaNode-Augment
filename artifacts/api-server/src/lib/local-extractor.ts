import nlp from "compromise";
import type { ExtractedCandidate } from "./extractor";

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

/* ── POS-based span validator (uses compromise's own tagging) ───────────── */

/**
 * Ask compromise directly whether a span is valid for a given entity type.
 * This runs on short already-extracted strings, so the re-parse cost is low.
 */
function posIsValid(text: string, mustBeProper = false): boolean {
  if (!text.trim() || text.length < 2) return false;
  const doc = nlp(text);
  // Compromise already knows what verbs, prepositions, and conjunctions look like
  if (doc.has("#Verb")) return false;
  if (doc.has("#Preposition")) return false;
  if (doc.has("#Conjunction")) return false;
  // A bare determiner with no proper noun is not an entity ("the", "a few")
  if (doc.has("#Determiner") && !doc.has("#ProperNoun")) return false;
  if (mustBeProper && !doc.has("#ProperNoun")) return false;
  return true;
}

/* ── Person-name specific cleanup ───────────────────────────────────────── */

function looksCapitalized(word: string): boolean {
  return /^[A-Z][a-z]/.test(word);
}

/**
 * Receives a raw person span that has already passed posIsValid.
 * Handles one remaining failure mode: compromise sometimes glues two full
 * names together ("Tony Norman Bob Mimlitch") as one span.
 * Returns 0, 1, or 2 cleaned name strings.
 */
function splitPersonSpan(raw: string): string[] {
  const words = raw.trim().split(/\s+/);

  // Reject unreasonably long spans (> 4 words is almost certainly not one name)
  if (words.length > 4) return [];

  // Four all-capitalized words → two First Last names stitched together
  if (words.length === 4 && words.every(looksCapitalized)) {
    return [`${words[0]} ${words[1]}`, `${words[2]} ${words[3]}`];
  }

  // Drop single-word "names" that are lowercase (slipped through somehow)
  if (words.length === 1 && !looksCapitalized(words[0])) return [];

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
  if (/defines|definition|means|is defined/.test(s)) return "defines";
  if (/supports|confirms|validates|corroborates/.test(s)) return "supports";
  if (/contradicts|refutes|disagrees|opposes/.test(s)) return "contradicts";
  if (/explains|describes|illustrates|clarifies/.test(s)) return "explains";
  if (/influences|inspires|motivated|shaped/.test(s)) return "influences";
  if (/questions|challenges|doubts/.test(s)) return "questions";
  if (/extends|builds on|expands/.test(s)) return "extends";
  if (from.nodeType === "person" && to.nodeType === "claim") return "authored";
  if (from.nodeType === "person" && to.nodeType === "organization") return "mentions";
  if (from.nodeType === "source") return "cites";
  return "mentions";
}

/* ── Chunk-level NLP with POS filtering at the source ──────────────────── */

const CHUNK_SIZE = 80_000;
const MAX_CHUNKS = 5;

function runNlpOnChunk(chunk: string) {
  const doc = nlp(chunk);

  // People and places must be proper nouns with no verbs/prepositions
  const people = (doc.people().json() as Array<{ text: string }>)
    .map((p) => p.text)
    .filter((t) => posIsValid(t, /* mustBeProper */ true));

  const places = (doc.places().json() as Array<{ text: string }>)
    .map((p) => p.text)
    .filter((t) => posIsValid(t, true));

  const orgs = (doc.organizations().json() as Array<{ text: string }>)
    .map((o) => o.text)
    .filter((t) => posIsValid(t, true));

  // Topics may include common nouns but still must not contain verbs
  const topics = (doc.topics().json() as Array<{ text: string }>)
    .map((t) => t.text)
    .filter((t) => posIsValid(t, false));

  // Compound nouns for concept nodes: multi-word, no verbs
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
  for (const p of dedupeStrings(expandedPeople).slice(0, 60)) addNode(p, "person", undefined, 0.85);
  for (const p of dedupeStrings(allPlaces).slice(0, 25)) addNode(p, "place", undefined, 0.82);
  for (const o of dedupeStrings(allOrgs).slice(0, 25)) addNode(o, "organization", undefined, 0.82);
  for (const t of dedupeStrings(allTopics).slice(0, 50)) addNode(t, "concept", undefined, 0.72);
  for (const n of dedupeStrings(allNouns).slice(0, 30)) addNode(n, "concept", undefined, 0.65);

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
