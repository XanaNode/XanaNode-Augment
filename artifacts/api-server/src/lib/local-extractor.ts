import nlp from "compromise";
import type { ExtractedCandidate } from "./extractor";

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/^[\s\u2018\u2019"'`.,;:!?()\[\]{}\-–—]+/, "")
    .replace(/[\s\u2018\u2019"'`.,;:!?()\[\]{}\-–—]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenSet(s: string): Set<string> {
  return new Set(
    normalize(s)
      .split(/\s+/)
      .filter((t) => t.length > 1)
  );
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
      const jaccard = jaccardSimilarity(ni, nj);

      if ((isSubstr && lenDiff < 25) || jaccard >= 0.75) {
        used.add(j);
        kept = pickCanonical([kept, canonicals[j]]);
      }
    }
    merged.push(kept);
  }

  return merged;
}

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

const LEADING_NON_NAME = /^(founded|created|built|started|written|authored|established|directed|produced|designed|invented|developed|named|called|known as|by|with|from|the|a|an|and|or|of|in|at|on|for|to|co[-\s]?founded?|co[-\s]?created?)\s+/i;

const TITLE_PREFIXES = /^(dr|mr|mrs|ms|prof|sir|dame|lord|lady|rev|st)\.\s+/i;

function looksCapitalized(word: string): boolean {
  return /^[A-Z][a-z]/.test(word);
}

function cleanPersonNames(raw: string): string[] {
  let s = raw.trim();

  let stripped = true;
  while (stripped) {
    stripped = false;
    const m = s.match(LEADING_NON_NAME);
    if (m) { s = s.slice(m[0].length).trim(); stripped = true; }
  }

  const words = s.split(/\s+/);
  const capWords = words.filter(looksCapitalized);

  if (words.length === 0 || capWords.length === 0) return [];

  if (words.length > 5) return [];

  if (words.length === 4 && capWords.length === 4) {
    const nameA = `${words[0]} ${words[1]}`;
    const nameB = `${words[2]} ${words[3]}`;
    return [nameA, nameB];
  }

  if (words.length > 4) return [];

  s = s.replace(TITLE_PREFIXES, "").trim();
  if (!s || s.split(/\s+/).length < 1) return [];

  return [s];
}

const CHUNK_SIZE = 80_000;
const MAX_CHUNKS = 5;

function runNlpOnChunk(chunk: string) {
  const doc = nlp(chunk);
  return {
    people: (doc.people().json() as Array<{ text: string }>).map((p) => p.text),
    places: (doc.places().json() as Array<{ text: string }>).map((p) => p.text),
    orgs: (doc.organizations().json() as Array<{ text: string }>).map((o) => o.text),
    topics: (doc.topics().json() as Array<{ text: string }>).map((t) => t.text),
    nouns: (doc.nouns().json() as Array<{ text: string }>)
      .map((n) => n.text)
      .filter((n) => n.split(" ").length >= 2 && n.length > 6),
    sentences: (doc.sentences().json() as Array<{ text: string }>).map((s) => s.text),
  };
}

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

  const cleanedPeople: string[] = [];
  for (const raw of allPeople) {
    for (const name of cleanPersonNames(raw)) cleanedPeople.push(name);
  }
  for (const p of dedupeStrings(cleanedPeople).slice(0, 60)) addNode(p, "person", undefined, 0.85);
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
    const title = s.slice(0, 80).trim();
    addNode(title, "claim", s.slice(0, 200), 0.63);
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
