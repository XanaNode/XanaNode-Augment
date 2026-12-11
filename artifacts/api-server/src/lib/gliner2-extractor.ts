import { contextChunks } from "./preprocess";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtractedCandidate } from "./extractor";
import { SCHEMA_EXTRACTOR_VERSION, sentenceSpans } from "./schema-extractor";
import { logger } from "./logger";

interface GlinerEntity {
  text?: string;
  label?: string;
  start?: number | null;
  end?: number | null;
  confidence?: number;
}

interface GlinerRelation { type: string; head: GlinerEntity; tail: GlinerEntity }
interface GlinerResult {
  relations?: GlinerRelation[];
  model?: string;
  entities?: GlinerEntity[];
}

const GLINER_ENTITY_LABELS = [
  "person",
  "organization",
  "place",
  "publication",
  "project",
  "technology",
] as const;

const TITLE_STOPWORDS = new Set([
  "after",
  "being",
  "contact",
  "copyright",
  "home",
  "please",
  "then",
  "when",
  "where",
  "about",
  "email",
  "website",
]);

const currentDir = path.dirname(fileURLToPath(import.meta.url));

function resolveAugmentRoot() {
  const candidates = [
    path.resolve(currentDir, "../../../.."),
    path.resolve(currentDir, "../../.."),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, "artifacts", "api-server", "python", "gliner2_runner.py"))) {
      return candidate;
    }
  }
  return candidates[0];
}

const augmentRoot = resolveAugmentRoot();

function defaultPythonPath() {
  const configured = process.env["XANANODE_GLINER2_PYTHON"];
  if (configured) return configured;
  const configFile = path.resolve(augmentRoot, ".local", "gliner2-runtime.json");
  if (fs.existsSync(configFile)) {
    const config = JSON.parse(fs.readFileSync(configFile, "utf8"));
    if (typeof config.python === "string") return path.resolve(augmentRoot, config.python);
  }
  const local = path.resolve(augmentRoot, "..", ".g2", "Scripts", "python.exe");
  if (fs.existsSync(local)) return local;
  const nested = path.resolve(augmentRoot, ".g2", "Scripts", "python.exe");
  if (fs.existsSync(nested)) return nested;
  return "";
}

function runnerPath() {
  return path.resolve(augmentRoot, "artifacts", "api-server", "python", "gliner2_runner.py");
}

function normalizeTitle(value: string) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/^[("'“‘\[]+|[)"'”’\].,;:!?]+$/g, "")
    .trim();
}

function normalizeKey(value: string) {
  return normalizeTitle(value).toLowerCase();
}

function isWeakTitle(title: string) {
  const clean = normalizeTitle(title);
  const key = normalizeKey(clean);
  if (!clean || clean.length < 3 || clean.length > 100) return true;
  if (/\bwww\s*\.|\.\s*(?:com|net|org)\b/i.test(clean)) return true;
  if (TITLE_STOPWORDS.has(key)) return true;
  if (/['’]s$/i.test(clean)) return true;
  if (/^(?:when|then|hence|please|don't|contact)\b/i.test(clean)) return true;
  if (/^(?:i|me|my|you|he|she|it|we|they|this|that)\b/i.test(clean)) return true;
  if (clean.split(/\s+/).length > 7) return true;
  return false;
}

function correctedLabel(_title: string, label: string, _sentenceText = "") { return label; }

function sentenceForOffset(spans: ReturnType<typeof sentenceSpans>, offset: number | null | undefined) {
  if (typeof offset !== "number") return null;
  return spans.find((span) => offset >= span.start && offset < span.end) ?? null;
}

function runGliner2(payload: Record<string, unknown>, timeoutMs = 120000): Promise<GlinerResult | null> {
  const python = defaultPythonPath();
  const runner = runnerPath();
  if (!python || !fs.existsSync(python) || !fs.existsSync(runner)) {
    if (process.env["XANANODE_REQUIRE_GLINER2"] === "1") throw new Error("GLiNER2 runtime unavailable; fallback disabled.");
    logger.warn({python, runner}, "GLiNER2 unavailable; using schema fallback");
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const child = spawn(python, [runner], {
      cwd: augmentRoot,
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        PYTHONUTF8: "1",
        HF_HOME: process.env["HF_HOME"] || path.resolve(augmentRoot, "..", ".runtimes", "huggingface"),
      },
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      logger.warn({ timeoutMs }, "GLiNER2 extraction timed out; falling back to schema extractor");
      resolve(null);
    }, timeoutMs);

    child.stdout.on("data", (chunk) => { stdout += String(chunk); });
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", (error) => {
      clearTimeout(timer);
      logger.warn({ error: String(error) }, "GLiNER2 extraction failed to start");
      resolve(null);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        logger.warn({ code, stderr: stderr.slice(0, 1200) }, "GLiNER2 extraction failed; falling back to schema extractor");
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(stdout) as GlinerResult);
      } catch (error) {
        logger.warn({ error: String(error), stdout: stdout.slice(0, 1200) }, "GLiNER2 returned invalid JSON");
        resolve(null);
      }
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

export async function extractCandidatesWithGliner2(text: string): Promise<ExtractedCandidate[] | null> {
  const source = String(text || "");
  if (!source.trim()) return [];
  const entities: GlinerEntity[] = [];
  const relations: GlinerRelation[] = [];
  for (const chunk of contextChunks(source)) {
    const result = await runGliner2({text: chunk.text, labels: GLINER_ENTITY_LABELS, model: process.env["XANANODE_GLINER2_MODEL"] || "fastino/gliner2-base-v1", relation_types: ["works_for", "located_in", "part_of", "owns", "depends_on", "requires", "uses", "authored"]});
    if (!result) {
      if (process.env["XANANODE_REQUIRE_GLINER2"] === "1") throw new Error("GLiNER2 extraction failed; fallback disabled. Check runtime diagnostics.");
      return null;
    }
    for (const rel of result.relations || []) relations.push({...rel, head:{...rel.head,start:typeof rel.head.start === "number" ? chunk.start+rel.head.start : null,end:typeof rel.head.end === "number" ? chunk.start+rel.head.end : null},tail:{...rel.tail,start:typeof rel.tail.start === "number" ? chunk.start+rel.tail.start : null,end:typeof rel.tail.end === "number" ? chunk.start+rel.tail.end : null}});
    for (const entity of result.entities || []) entities.push({...entity, start: typeof entity.start === "number" ? chunk.start + entity.start : null, end: typeof entity.end === "number" ? chunk.start + entity.end : null});
  }
  // Remove overlap duplicates without collapsing distinct occurrences.
  const unique = new Map<string, GlinerEntity>();
  for (const e of entities) unique.set(`${e.label}:${e.start}:${e.end}:${e.text}`, e);
  entities.splice(0, entities.length, ...unique.values());
  if (!entities.length && !relations.length) return [];
  const spans = sentenceSpans(source);
  const seen = new Set<string>();
  const candidates: ExtractedCandidate[] = [];

  for (const entity of entities) {
    if (typeof entity.start !== "number" || typeof entity.end !== "number" || source.slice(entity.start, entity.end) !== entity.text) continue;
    const title = normalizeTitle(entity.text || "");
    const sentence = sentenceForOffset(spans, entity.start);
    const label = correctedLabel(title, normalizeTitle(entity.label || "").toLowerCase(), sentence?.text || "");
    if (isWeakTitle(title)) continue;
    if (!GLINER_ENTITY_LABELS.includes(label as typeof GLINER_ENTITY_LABELS[number])) continue;
    const confidence = typeof entity.confidence === "number" && Number.isFinite(entity.confidence)
      ? entity.confidence
      : 0;
    if (confidence < 0.62) continue;
    const key = `${label}:${normalizeKey(title)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push({
      kind: "node",
      candidateKey: `gliner:${key}`,
      nodeType: label,
      title,
      summary: `Candidate ${label} extracted by GLiNER2.`,
      sourceFragment: sentence?.text || title,
      confidence,
      evidence: {
        extractor: "xananode-augment-gliner2",
        schemaVersion: SCHEMA_EXTRACTOR_VERSION,
        sourceOffsets: typeof entity.start === "number" && typeof entity.end === "number"
          ? {
              start: entity.start,
              end: entity.end,
              sentenceIndex: sentence?.index,
            }
          : undefined,
        evidenceText: sentence?.text || title,
        mentions: entities.filter(e=>normalizeKey(e.text || "")===normalizeKey(title) && normalizeTitle(e.label || "").toLowerCase()===label).map(e=>({start:e.start,end:e.end,text:e.text})),
        needsReview: true,
        reviewReason: "Model extraction is a candidate, not a verified fact.",
        canonicalTitle: title,
        entity: {
          label,
          spanText: title,
        },
      },
    });
  }

  return addGroundedRelations(source, candidates, relations);
}

// Relation predictions remain reviewable suggestions. Only literal, same-sentence
// endpoints are linked; ambiguous names and unsupported spans are not guessed.
export function addGroundedRelations(source: string, candidates: ExtractedCandidate[], relations: GlinerRelation[]) {
  const spans = sentenceSpans(source), seen = new Set<string>();
  for (const rel of relations) {
    const endpoints = [rel.head,rel.tail];
    if (endpoints.some(e=>typeof e.start !== "number" || typeof e.end !== "number" || source.slice(e.start!,e.end!) !== e.text || typeof e.confidence !== "number" || e.confidence < 0.62)) continue;
    const sentence = sentenceForOffset(spans,rel.head.start);
    if (!sentence || rel.tail.start! < sentence.start || rel.tail.end! > sentence.end || rel.head.end! > sentence.end) continue;
    const identity: ExtractedCandidate[] = [];
    for (const e of endpoints) {
      const matches=candidates.filter(c=>c.kind === "node" && normalizeKey(c.title) === normalizeKey(e.text!));
      if (matches.length > 1) break;
      let node=matches[0];
      if (!node) {
        const title=normalizeTitle(e.text!);
        if (!title || title.length > 120) break;
        node={kind:"node",nodeType:"concept",candidateKey:`gliner:endpoint:${normalizeKey(title)}`,title,summary:"Unclassified relation endpoint; requires review.",sourceFragment:sentence.text,confidence:e.confidence!,evidence:{extractor:"xananode-augment-gliner2",schemaVersion:SCHEMA_EXTRACTOR_VERSION,needsReview:true,sourceOffsets:{start:e.start!,end:e.end!},evidenceText:sentence.text}};
        candidates.push(node);
      }
      identity.push(node);
    }
    if (identity.length !== 2 || identity[0] === identity[1]) continue;
    const key=[identity[0].candidateKey,rel.type,identity[1].candidateKey,sentence.start].join(":");
    if (seen.has(key)) continue; seen.add(key);
    candidates.push({kind:"relationship",relationshipType:rel.type,fromTitle:identity[0].title,toTitle:identity[1].title,fromKey:identity[0].candidateKey,toKey:identity[1].candidateKey,title:`${identity[0].title} ${rel.type} ${identity[1].title}`,summary:`Unverified model suggestion: ${sentence.text}`,sourceFragment:sentence.text,confidence:Math.min(rel.head.confidence!,rel.tail.confidence!),evidence:{extractor:"xananode-augment-gliner2-relations",schemaVersion:SCHEMA_EXTRACTOR_VERSION,needsReview:true,reviewReason:"Check relation direction, negation, attribution and temporal scope against quoted source.",sourceOffsets:{start:sentence.start,end:sentence.end,sentenceIndex:sentence.index},evidenceText:sentence.text,assertion:{status:"unverified_model_suggestion",qualified:/\b(?:not|never|may|might|could|denied|claims?|said|if)\b/i.test(sentence.text)},mentions:endpoints.map(e=>({text:e.text,start:e.start,end:e.end}))}});
  }
  return candidates;
}
