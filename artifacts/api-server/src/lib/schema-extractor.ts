import { sentenceSpans } from "./preprocess";
export { sentenceSpans } from "./preprocess";
import type { CandidateEvidence, ExtractedCandidate } from "./extractor";

export const SCHEMA_EXTRACTOR_VERSION = "xananode-augment-schema@0.1.0";

export const ENTITY_LABELS = [
  "person",
  "organization",
  "place",
  "publication",
  "project",
  "technology",
  "concept",
] as const;

export const EVENT_TYPES = [
  "creation",
  "publication",
  "purchase",
  "ownership",
  "discovery",
  "meeting",
  "travel",
  "collaboration",
  "statement",
] as const;

type EntityLabel = typeof ENTITY_LABELS[number];
type EventType = typeof EVENT_TYPES[number];

interface SentenceSpan {
  text: string;
  start: number;
  end: number;
  index: number;
}

interface EntityMention {
  title: string;
  label: EntityLabel;
  start: number;
  end: number;
  sentenceIndex: number;
  sentenceText: string;
  confidence: number;
  reviewReason?: string;
}

interface EventHit {
  title: string;
  type: EventType;
  trigger: string;
  start: number;
  end: number;
  sentenceIndex: number;
  sentenceText: string;
  participants: Array<{ role: string; title: string; label?: string }>;
  dateText?: string;
  locationText?: string;
  status: "occurred" | "planned" | "alleged" | "denied";
  confidence: number;
  reviewReason?: string;
}

const HONORIFICS = new Set(["Mr", "Mrs", "Ms", "Dr", "Prof", "Sir", "Dame", "St"]);
const COMMON_FALSE_ENTITIES = new Set([
  "I", "It", "The", "This", "That", "There", "When", "Where", "What", "Why", "How",
  "Chapter", "Contents", "Copyright", "Introduction", "Epilogue", "Appendix"
]);

const ORG_TERMS = /\b(?:inc|corp|corporation|company|press|publishing|university|college|institute|agency|committee|department|studio|systems|labs|foundation|society)\b/i;
const PUBLICATION_TERMS = /\b(?:book|novel|article|essay|magazine|journal|newspaper|epub|edition|guide|manual)\b/i;
const TECH_TERMS = /\b(?:software|system|computer|network|database|protocol|program|machine|engine|terminal|interface|hypertext|internet|web)\b/i;
const PLACE_HINTS = /\b(?:street|road|avenue|city|county|state|country|kingdom|island|planet|galaxy|station|office|house|home)\b/i;
const DATE_PATTERN = /\b(?:\d{4}|Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b[^,.;&)]{0,32}/i;

const EVENT_RULES: Array<{ type: EventType; trigger: RegExp; roleFrom: string; roleTo: string; relationship: string }> = [
  { type: "creation", trigger: /\b(?:created|made|built|designed|invented|developed|wrote)\b/i, roleFrom: "creator", roleTo: "work", relationship: "created" },
  { type: "publication", trigger: /\b(?:published|released|appeared|issued|printed)\b/i, roleFrom: "publisher", roleTo: "work", relationship: "published" },
  { type: "purchase", trigger: /\b(?:purchased|bought|acquired)\b/i, roleFrom: "buyer", roleTo: "object", relationship: "purchased" },
  { type: "ownership", trigger: /\b(?:owned|owns|current owner|belongs to)\b/i, roleFrom: "owner", roleTo: "object", relationship: "owned" },
  { type: "discovery", trigger: /\b(?:found|discovered|identified|located)\b/i, roleFrom: "finder", roleTo: "object", relationship: "found" },
  { type: "meeting", trigger: /\b(?:met|meeting|interviewed|visited)\b/i, roleFrom: "participant", roleTo: "participant", relationship: "participated_in" },
  { type: "collaboration", trigger: /\b(?:collaborated|worked with|joined|helped)\b/i, roleFrom: "participant", roleTo: "participant", relationship: "collaborated_with" },
  { type: "statement", trigger: /\b(?:said|stated|claimed|argued|explained|described)\b/i, roleFrom: "speaker", roleTo: "claim", relationship: "asserted" },
];

function normalizeSpace(value: string) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normalizeKey(value: string) {
  return normalizeSpace(value).toLowerCase().replace(/['’]s\b/g, "");
}

function titleFromSpan(value: string) {
  return normalizeSpace(value)
    .replace(/^[("'“‘\[]+|[)"'”’\].,;:!?]+$/g, "")
    .replace(/\b(?:Inc|Corp|Ltd)\.$/, (match) => match.slice(0, -1));
}

function guessEntityLabel(title: string, sentence: string): EntityLabel {
  const surrounding = title; // Do not classify every name by an unrelated noun elsewhere in the sentence.
  if (ORG_TERMS.test(surrounding)) return "organization";
  if (PUBLICATION_TERMS.test(surrounding) || /^The Hitchhiker/i.test(title)) return "publication";
  if (TECH_TERMS.test(surrounding)) return "technology";
  if (PLACE_HINTS.test(surrounding)) return "place";
  const words = title.split(/\s+/);
  if (words.length >= 2 && words.length <= 4 && words.every((word) => /^[A-Z][a-z.'-]+$/.test(word))) return "person";
  return "concept";
}

function mentionEvidence(mention: EntityMention): CandidateEvidence {
  return {
    extractor: "xananode-augment-schema-local",
    schemaVersion: SCHEMA_EXTRACTOR_VERSION,
    sourceOffsets: {
      start: mention.start,
      end: mention.end,
      sentenceIndex: mention.sentenceIndex,
    },
    evidenceText: mention.sentenceText,
    canonicalTitle: mention.title,
    needsReview: Boolean(mention.reviewReason),
    reviewReason: mention.reviewReason,
    entity: {
      label: mention.label,
      spanText: mention.title,
    },
  };
}

function eventEvidence(event: EventHit): CandidateEvidence {
  const triggerStart = event.sentenceText.search(new RegExp(event.trigger.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
  return {
    extractor: "xananode-augment-schema-local",
    schemaVersion: SCHEMA_EXTRACTOR_VERSION,
    sourceOffsets: {
      start: event.start,
      end: event.end,
      sentenceIndex: event.sentenceIndex,
    },
    evidenceText: event.sentenceText,
    needsReview: Boolean(event.reviewReason),
    reviewReason: event.reviewReason,
    event: {
      type: event.type,
      trigger: event.trigger,
      triggerOffsets: triggerStart >= 0
        ? { start: event.start + triggerStart, end: event.start + triggerStart + event.trigger.length }
        : undefined,
      status: event.status,
      participants: event.participants,
      dateText: event.dateText,
      locationText: event.locationText,
    },
  };
}

function extractEntityMentions(spans: SentenceSpan[]): EntityMention[] {
  const mentions: EntityMention[] = [];
  const entityPattern = /\b(?:[A-Z][A-Za-z0-9.'-]*|[A-Z]{2,})(?:\s+(?:of|the|and|&|[A-Z][A-Za-z0-9.'-]*|[A-Z]{2,})){0,5}\b/g;

  for (const sentence of spans) {
    let match: RegExpExecArray | null;
    while ((match = entityPattern.exec(sentence.text))) {
      const title = titleFromSpan(match[0]);
      if (!title || title.length < 3 || title.length > 100) continue;
      if (HONORIFICS.has(title) || COMMON_FALSE_ENTITIES.has(title)) continue;
      if (/^(?:A|An|And|But|Or|For|To|In|On|At)\b/.test(title)) continue;
      const words = title.split(/\s+/);
      if (words.length === 1 && !/[A-Z]{2,}/.test(title) && title.length < 5) continue;
      const isHeading = /^\s*#{1,6}\s*$/.test(sentence.text.slice(0, match.index).split(/\r?\n/).at(-1) || "");
      const label = isHeading ? "concept" : guessEntityLabel(title, sentence.text);
      mentions.push({
        title,
        label,
        start: sentence.start + match.index,
        end: sentence.start + match.index + match[0].length,
        sentenceIndex: sentence.index,
        sentenceText: sentence.text,
        confidence: label === "concept" ? 0.62 : 0.78,
        reviewReason: "Heuristic capitalized span; entity type requires review.",
      });
    }
  }

  return mentions;
}

function canonicalMentions(mentions: EntityMention[]): EntityMention[] {
  const byKey = new Map<string, EntityMention>();
  for (const mention of mentions) {
    const key = `${mention.label}:${normalizeKey(mention.title)}`;
    const existing = byKey.get(key);
    if (!existing || mention.confidence > existing.confidence || mention.title.length > existing.title.length) {
      byKey.set(key, mention);
    }
  }
  return Array.from(byKey.values()).sort((a, b) => a.start - b.start);
}

function mentionsInSentence(mentions: EntityMention[], sentence: SentenceSpan) {
  return mentions.filter((mention) => mention.sentenceIndex === sentence.index);
}

function extractEvents(spans: SentenceSpan[], mentions: EntityMention[]): EventHit[] {
  const events: EventHit[] = [];
  for (const sentence of spans) {
    const sentenceMentions = mentionsInSentence(mentions, sentence);
    if (sentenceMentions.length === 0) continue;
    for (const rule of EVENT_RULES) {
      const match = rule.trigger.exec(sentence.text);
      if (!match) continue;
      const first = sentenceMentions[0];
      const second = sentenceMentions.find((mention) => mention.title !== first.title);
      const trigger = match[0];
      const participants = [
        { role: "mentioned participant", title: first.title, label: first.label },
        ...(second ? [{ role: "mentioned participant", title: second.title, label: second.label }] : []),
      ];
      const dateText = sentence.text.match(DATE_PATTERN)?.[0]?.trim();
      const location = sentenceMentions.find((mention) => mention.label === "place");
      events.push({
        title: `${first.title} ${rule.type} event at ${sentence.start}`.slice(0, 120),
        type: rule.type,
        trigger,
        start: sentence.start,
        end: sentence.end,
        sentenceIndex: sentence.index,
        sentenceText: sentence.text,
        participants,
        dateText,
        locationText: location?.title,
        status: /\b(?:alleged|reportedly|claimed)\b/i.test(sentence.text)
          ? "alleged"
          : /\b(?:not|never|denied)\b/i.test(sentence.text)
            ? "denied"
            : /\b(?:will|planned|scheduled)\b/i.test(sentence.text)
              ? "planned"
              : "occurred",
        confidence: second ? 0.74 : 0.64,
        reviewReason: "Trigger and co-mentioned participants; semantic roles have not been established.",
      });
    }
  }
  return events;
}

export function extractCandidatesWithSchema(text: string): ExtractedCandidate[] {
  const spans = sentenceSpans(text);
  const allMentions = extractEntityMentions(spans);
  const mentions = canonicalMentions(allMentions);
  const events = extractEvents(spans, allMentions);
  const candidates: ExtractedCandidate[] = [];

  for (const mention of mentions) {
    candidates.push({
      kind: "node",
      nodeType: mention.label,
      title: mention.title,
      summary: `Candidate ${mention.label} extracted with source offsets.`,
      sourceFragment: mention.sentenceText,
      confidence: mention.confidence,
      evidence: { ...mentionEvidence(mention), mentions: allMentions.filter(m => m.label === mention.label && normalizeKey(m.title) === normalizeKey(mention.title)).map(m => ({start:m.start,end:m.end,text:m.title,sentenceIndex:m.sentenceIndex})) },
    });
  }

  for (const event of events) {
    candidates.push({
      kind: "node",
      nodeType: "event",
      title: event.title,
      summary: `${event.type} event; status: ${event.status}.`,
      sourceFragment: event.sentenceText,
      confidence: event.confidence,
      evidence: eventEvidence(event),
    });
  }

  for (const event of events) {
    for (const participant of event.participants) {
      const relationship = "mentions";
      candidates.push({
        kind: "relationship",
        relationshipType: relationship,
        title: `${participant.title} ${relationship.replace(/_/g, " ")} ${event.title}`.slice(0, 200),
        fromTitle: event.title,
        toTitle: participant.title,
        summary: `The proposed event passage mentions ${participant.title}; no actor role is inferred.`,
        sourceFragment: event.sentenceText,
        confidence: Math.max(0.58, event.confidence - 0.05),
        evidence: eventEvidence(event),
      });
    }
  }

  return candidates;
}
