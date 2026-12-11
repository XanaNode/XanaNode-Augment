import { createHash } from "node:crypto";
import {
  listAllCandidates,
  listSessions,
  createCandidates,
  updateCandidate,
  getCandidate,
  type StoredCandidate,
} from "./local-store";

export const isIdentitySuggestion = (c: StoredCandidate) =>
  c.evidence?.extractor === "cross-source-identity-v1";
const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const types = new Set([
  "person",
  "organization",
  "place",
  "event",
  "concept",
  "technology",
  "project",
  "publication",
]);
const aliases = (c: StoredCandidate) =>
  [
    c.title,
    ...(Array.isArray(c.evidence?.aliases)
      ? c.evidence.aliases.filter((a): a is string => typeof a === "string")
      : []),
  ]
    .map(norm)
    .filter(Boolean);
const identifiers = (c: StoredCandidate): Record<string, string> => {
  const raw = c.evidence?.identifiers;
  return raw && typeof raw === "object"
    ? Object.fromEntries(
        Object.entries(raw)
          .filter(([k, v]) => k && typeof v === "string" && v.trim())
          .map(([k, v]) => [k, String(v).trim()]),
      )
    : {};
};
export function identityReasons(a: StoredCandidate, b: StoredCandidate) {
  if (
    a.sessionId === b.sessionId ||
    !types.has(a.nodeType || "") ||
    a.nodeType !== b.nodeType
  )
    return null;
  const ai = identifiers(a),
    bi = identifiers(b),
    shared = Object.keys(ai).filter((k) => bi[k]);
  if (shared.some((k) => ai[k] !== bi[k])) return null;
  const reasons: string[] = [];
  if (shared.length)
    reasons.push("Matching explicit identifier: " + shared.join(", "));
  if (aliases(a).some((n) => aliases(b).includes(n)))
    reasons.push(
      "Matching name or recorded alias; names alone do not establish identity",
    );
  if (
    !reasons.length &&
    ["organization", "technology", "project"].includes(a.nodeType || "")
  ) {
    const initials = (title: string) =>
      norm(title)
        .split(" ")
        .filter((w) => !["the", "of", "and"].includes(w))
        .map((w) => w[0])
        .join("");
    if (
      (norm(a.title).length >= 2 &&
        norm(a.title).length <= 8 &&
        norm(a.title) === initials(b.title) &&
        norm(b.title).includes(" ")) ||
      (norm(b.title).length >= 2 &&
        norm(b.title).length <= 8 &&
        norm(b.title) === initials(a.title) &&
        norm(a.title).includes(" "))
    )
      reasons.push(
        "Name may be an abbreviation of the other record; verify against both sources",
      );
  }
  if (!reasons.length) return null;
  const words = (text: string) =>
    new Set(
      norm(text)
        .split(" ")
        .filter((w) => w.length > 4),
    );
  const left = words(a.sourceFragment || a.summary || ""),
    right = words(b.sourceFragment || b.summary || "");
  const overlap = [...left]
    .filter(
      (w) => right.has(w) && !aliases(a).some((n) => n.split(" ").includes(w)),
    )
    .slice(0, 8);
  if (overlap.length)
    reasons.push(
      "Shared context words (supporting clues only): " + overlap.join(", "),
    );
  return reasons;
}
export async function suggestCrossSourceIdentities(sessionId: number) {
  const all = await listAllCandidates(),
    sessions = await listSessions();
  const current = sessions.find((s) => s.id === sessionId);
  if (!current) throw Error("Session not found");
  const incoming = all.filter(
    (c) =>
      c.sessionId === sessionId && c.kind === "node" && c.status !== "rejected",
  );
  const existing = all.filter(
    (c) =>
      c.sessionId !== sessionId && c.kind === "node" && c.status === "accepted",
  );
  const suggestions = [];
  for (const a of incoming)
    for (const b of existing) {
      const reasons = identityReasons(a, b);
      if (!reasons) continue;
      // A dismissal survives refresh, and an already reviewed pair is never recreated.
      if (
        all.some(
          (c) =>
            isIdentitySuggestion(c) &&
            ((c.fromCandidateId === a.id && c.toCandidateId === b.id) ||
              (c.fromCandidateId === b.id && c.toCandidateId === a.id) ||
              (c.evidence?.proposedFromId === a.id &&
                c.evidence?.proposedToId === b.id) ||
              (c.evidence?.proposedFromId === b.id &&
                c.evidence?.proposedToId === a.id)),
        )
      )
        continue;
      const previous = sessions.find((s) => s.id === b.sessionId);
      suggestions.push({
        sessionId,
        kind: "relationship" as const,
        nodeType: null,
        relationshipType: "possible_match",
        title: `${a.title} — possible match — ${b.title}`,
        summary: reasons.join(". "),
        sourceFragment: a.sourceFragment,
        confidence: 0,
        status: "pending" as const,
        reviewNote: null,
        fromCandidateId: a.id,
        toCandidateId: b.id,
        evidence: {
          extractor: "cross-source-identity-v1",
          proposedFromId: a.id,
          proposedToId: b.id,
          needsReview: true,
          reviewReason:
            "Human decision required. No merge or factual inference has been made.",
          reasons,
          sourceRecords: [
            {
              candidateId: a.id,
              sessionId: a.sessionId,
              title: current.title,
              url: current.sourceUrl,
              quote: a.sourceFragment,
              sourceTextHash: createHash("sha256")
                .update(current.sourceText || "")
                .digest("hex"),
            },
            {
              candidateId: b.id,
              sessionId: b.sessionId,
              title: previous?.title,
              url: previous?.sourceUrl,
              quote: b.sourceFragment,
              sourceTextHash: createHash("sha256")
                .update(previous?.sourceText || "")
                .digest("hex"),
            },
          ],
          scoreMeaning: "No calibrated identity probability is asserted",
        },
      });
    }
  return createCandidates(suggestions);
}
export async function reviewIdentity(
  id: number,
  input: { decision: string; targetId?: number; note?: string },
) {
  const c = await getCandidate(id);
  if (!c || !isIdentitySuggestion(c))
    throw Error("Identity suggestion not found");
  if (
    !["same_entity", "possible_match", "rejected", "pending"].includes(
      input.decision,
    )
  )
    throw Error("Invalid review decision");
  const from = await getCandidate(c.fromCandidateId!),
    to = await getCandidate(input.targetId ?? c.toCandidateId!);
  if (["same_entity", "possible_match"].includes(input.decision)) {
    if (
      !from ||
      !to ||
      from.kind !== "node" ||
      to.kind !== "node" ||
      from.sessionId === to.sessionId
    )
      throw Error("Choose records from different sources");
    if (from.status !== "accepted" || to.status !== "accepted")
      throw Error("Accept both source records before approving a link");
    if (from.nodeType !== to.nodeType)
      throw Error("Record types differ; correct their types before linking");
  }
  const history = Array.isArray(c.evidence?.reviewHistory)
    ? c.evidence.reviewHistory
    : [];
  return updateCandidate(id, {
    toCandidateId: to?.id ?? c.toCandidateId,
    relationshipType:
      input.decision === "same_entity" ? "same_entity" : "possible_match",
    status:
      input.decision === "pending"
        ? "pending"
        : input.decision === "rejected"
          ? "rejected"
          : "accepted",
    reviewNote: input.note || null,
    evidence: {
      ...c.evidence,
      needsReview: input.decision !== "same_entity",
      reviewHistory: [
        ...history,
        {
          at: new Date().toISOString(),
          decision: input.decision,
          fromCandidateId: from?.id ?? c.fromCandidateId,
          toCandidateId: to?.id ?? c.toCandidateId,
          note: input.note || "",
          previousStatus: c.status,
        },
      ],
      reviewedTarget: to
        ? {
            id: to.id,
            title: to.title,
            sessionId: to.sessionId,
            quote: to.sourceFragment,
          }
        : null,
    },
  });
}
