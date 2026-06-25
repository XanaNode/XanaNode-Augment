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

export function extractCandidatesLocally(text: string): ExtractedCandidate[] {
  const doc = nlp(text.slice(0, 12000));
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

  const people = dedupe(
    (doc.people().json() as Array<{ text: string }>).map((p) => p.text)
  );
  for (const p of people.slice(0, 10)) addNode(p, "person", undefined, 0.85);

  const places = dedupe(
    (doc.places().json() as Array<{ text: string }>).map((p) => p.text)
  );
  for (const p of places.slice(0, 6)) addNode(p, "place", undefined, 0.82);

  const orgs = dedupe(
    (doc.organizations().json() as Array<{ text: string }>).map((o) => o.text)
  );
  for (const o of orgs.slice(0, 6)) addNode(o, "organization", undefined, 0.82);

  const topics = dedupe(
    (doc.topics().json() as Array<{ text: string }>).map((t) => t.text)
  );
  for (const t of topics.slice(0, 12)) addNode(t, "concept", undefined, 0.72);

  const multiWordNouns = dedupe(
    (doc.nouns().json() as Array<{ text: string }>)
      .map((n) => n.text)
      .filter((n) => n.split(" ").length >= 2 && n.length > 6)
  );
  for (const n of multiWordNouns.slice(0, 10)) addNode(n, "concept", undefined, 0.65);

  const sentences = doc.sentences().json() as Array<{ text: string }>;

  const questionSentences = sentences.filter((s) => s.text.includes("?"));
  for (const q of questionSentences.slice(0, 5)) {
    addNode(q.text.slice(0, 80).trim(), "question", q.text.slice(0, 200), 0.75);
  }

  const declaratives = sentences.filter(
    (s) => !s.text.includes("?") && s.text.length > 40 && s.text.length < 200
  );
  for (const s of declaratives.slice(0, 8)) {
    const title = s.text.slice(0, 80).trim();
    addNode(title, "claim", s.text.slice(0, 200), 0.63);
  }

  const addedNodes = candidates.filter((c) => c.kind === "node");
  const seenRels = new Set<string>();

  for (const sentence of sentences) {
    const inSentence = addedNodes.filter((n) =>
      sentence.text.toLowerCase().includes(n.title.toLowerCase())
    );
    if (inSentence.length >= 2) {
      const from = inSentence[0];
      const to = inSentence[1];
      if (from.title === to.title) continue;
      const relKey = `${from.title}→${to.title}`;
      if (seenRels.has(relKey)) continue;
      seenRels.add(relKey);
      const relType = guessRelType(sentence.text, from, to);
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
