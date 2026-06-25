import nlp from "compromise";
import type { ExtractedCandidate } from "./extractor";

function dedupe(arr: string[]): string[] {
  const seen = new Set<string>();
  return arr.filter((t) => {
    const k = t.toLowerCase().trim();
    if (!k || k.length < 3 || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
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
  const seenTitles = new Set<string>();

  function addNode(
    title: string,
    nodeType: string,
    sourceFragment?: string,
    confidence = 0.7
  ) {
    const key = title.toLowerCase().trim();
    if (!key || key.length < 3 || seenTitles.has(key) || title.length > 120) return;
    seenTitles.add(key);
    candidates.push({
      kind: "node",
      nodeType,
      title: title.trim(),
      summary: undefined,
      sourceFragment,
      confidence,
    });
  }

  for (const p of dedupe(allPeople).slice(0, 50)) addNode(p, "person", undefined, 0.85);
  for (const p of dedupe(allPlaces).slice(0, 25)) addNode(p, "place", undefined, 0.82);
  for (const o of dedupe(allOrgs).slice(0, 25)) addNode(o, "organization", undefined, 0.82);
  for (const t of dedupe(allTopics).slice(0, 50)) addNode(t, "concept", undefined, 0.72);
  for (const n of dedupe(allNouns).slice(0, 30)) addNode(n, "concept", undefined, 0.65);

  const questionSentences = allSentences.filter((s) => s.includes("?"));
  for (const q of questionSentences.slice(0, 20)) {
    addNode(q.slice(0, 80).trim(), "question", q.slice(0, 200), 0.75);
  }

  const declaratives = allSentences.filter(
    (s) => !s.includes("?") && s.length > 40 && s.length < 200
  );
  for (const s of declaratives.slice(0, 25)) {
    const title = s.slice(0, 80).trim();
    addNode(title, "claim", s.slice(0, 200), 0.63);
  }

  const addedNodes = candidates.filter((c) => c.kind === "node");
  const seenRels = new Set<string>();

  for (const sentence of allSentences.slice(0, 3000)) {
    const inSentence = addedNodes.filter((n) =>
      sentence.toLowerCase().includes(n.title.toLowerCase())
    );
    if (inSentence.length >= 2) {
      const from = inSentence[0];
      const to = inSentence[1];
      if (from.title === to.title) continue;
      const relKey = `${from.title}→${to.title}`;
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
