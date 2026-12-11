import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  acceptSessionCandidates,
  buildAcceptedSessionEnvelope,
  createExtractedSession,
  suggestRelationshipsForSession,
  writeAcceptedSessionArchive
} from "./lib/substrate-service";
import { startAugmentService } from "./server";
import packageJson from "../../../package.json" with { type: "json" };

function readArg(args: string[], name: string) {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  return args[index + 1];
}

function hasFlag(args: string[], name: string) {
  return args.includes(name);
}

function printJson(value: unknown) {
  console.log(JSON.stringify(value, null, 2));
}

function usage() {
  console.log(`XanaNode Augment headless CLI

Commands:
  serve [--port 8788] [--host 127.0.0.1]
  ingest --title <title> --source-type <text|url|pdf|epub|docx|github> [--source-text <text> | --source-url <url> | --source-file <path>] [--accept-nodes] [--suggest-relationships] [--accept-all] [--json]
  export --session <id> --out <path> [--format substrate|json] [--json]
`);
}

export async function runAugmentCli(argv = process.argv) {
  const args = argv.slice(2);
  const command = args[0];

  if (hasFlag(args, "--version") || hasFlag(args, "-v")) {
    console.log(packageJson.version || "0.0.0");
    return;
  }

  if (!command || hasFlag(args, "--help") || hasFlag(args, "-h")) {
    usage();
    return;
  }

  if (command === "serve") {
    const port = Number(readArg(args, "--port") || process.env["PORT"] || 8788);
    const host = readArg(args, "--host") || process.env["HOST"] || "127.0.0.1";
    await startAugmentService({ port, host });
    return;
  }

  if (command === "ingest") {
    const title = readArg(args, "--title");
    const sourceType = readArg(args, "--source-type") as "text" | "url" | "pdf" | "epub" | "docx" | "github" | undefined;
    if (!title || !sourceType) {
      throw new Error("ingest requires --title and --source-type");
    }
    let sourceText = readArg(args, "--source-text") || null;
    const sourceUrl = readArg(args, "--source-url") || null;
    const sourceFile = readArg(args, "--source-file");
    if (sourceFile) {
      const resolved = path.resolve(sourceFile);
      if (["pdf", "epub", "docx"].includes(sourceType)) {
        sourceText = fs.readFileSync(resolved).toString("base64");
      } else {
        sourceText = fs.readFileSync(resolved, "utf8");
      }
    }

    const { session, extraction } = await createExtractedSession({
      title,
      sourceType,
      sourceText,
      sourceUrl
    });

    let acceptedNodes = 0;
    let suggestedRelationships = 0;
    let acceptedRelationships = 0;

    if (hasFlag(args, "--accept-nodes") || hasFlag(args, "--accept-all")) {
      acceptedNodes = await acceptSessionCandidates(session.id, { kind: "node" });
    }
    if (hasFlag(args, "--suggest-relationships") || hasFlag(args, "--accept-all")) {
      const suggestionResult = await suggestRelationshipsForSession(session.id);
      suggestedRelationships = suggestionResult.extractedCount;
    }
    if (hasFlag(args, "--accept-all")) {
      acceptedRelationships = await acceptSessionCandidates(session.id, { kind: "relationship" });
    }

    const result = {
      session,
      extraction,
      accepted_nodes: acceptedNodes,
      suggested_relationships: suggestedRelationships,
      accepted_relationships: acceptedRelationships
    };
    if (hasFlag(args, "--json")) {
      printJson(result);
    } else {
      console.log(`Created session ${session.id}: ${session.title}`);
      console.log(extraction.message);
      if (acceptedNodes) console.log(`Accepted nodes: ${acceptedNodes}`);
      if (suggestedRelationships) console.log(`Suggested relationships: ${suggestedRelationships}`);
      if (acceptedRelationships) console.log(`Accepted relationships: ${acceptedRelationships}`);
    }
    return;
  }

  if (command === "export") {
    const sessionId = Number(readArg(args, "--session"));
    const out = readArg(args, "--out");
    const format = readArg(args, "--format") || "substrate";
    if (!sessionId || !out) {
      throw new Error("export requires --session and --out");
    }

    if (format === "json") {
      const envelope = await buildAcceptedSessionEnvelope(sessionId);
      const outputPath = path.resolve(out);
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, JSON.stringify(envelope, null, 2));
      if (hasFlag(args, "--json")) {
        printJson({ output: outputPath, format: "json", counts: envelope.counts, validation: envelope.validation });
      } else {
        console.log(`Wrote JSON substrate bundle to ${outputPath}`);
      }
      return;
    }

    const { archivePath, envelope } = await writeAcceptedSessionArchive(sessionId, out);
    if (hasFlag(args, "--json")) {
      printJson({ output: archivePath, format: "substrate", counts: envelope.counts, validation: envelope.validation });
    } else {
      console.log(`Wrote substrate archive to ${archivePath}`);
    }
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

const isDirectRun = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(path.resolve(entry)).href;
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  runAugmentCli().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
