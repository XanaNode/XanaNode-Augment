# XanaNode Augment

XanaNode Augment is the document-intake and assisted-structuring tool in the XanaNode stack. It reads source material, proposes candidate nodes and typed relationships, and keeps everything reviewable before it becomes part of a substrate.

Right now Augment is intentionally local-first and deterministic. It does not depend on hosted LLM calls. It uses local NLP heuristics to turn pasted text, URLs, PDFs, and public GitHub repositories into reviewable XanaNode-shaped candidates.

## Position In The Stack

```text
XanaNode Protocol
  -> XanaNode Core SDK
    -> XanaNode Workspace
      -> XanaNode Augment
```

Augment is not the protocol and it is not the final authority on meaning. It is a capture-and-review layer that should stay compatible with Core, Workspace, Studio, Hugo, and future projection layers.

## What Augment Does

- Ingest source material from pasted text, web URLs, PDFs, EPUB ebooks, DOCX documents, and public GitHub repositories
- Extract candidate concepts, claims, questions, people, places, organizations, and source fragments
- Suggest typed relationships between accepted nodes
- Keep every suggestion reviewable instead of silently promoting it to truth
- Export reviewed results as XanaNode-compatible substrate data

## What Augment Does Not Do

- Replace Core validation rules
- Invent hidden knowledge that cannot be traced back to source material
- Collapse disagreement into a single polished answer
- Depend on a remote AI provider just to function

## Design Rules

### Human Review First

Every candidate stays provisional until a person accepts it.

### Provenance Before Polish

Source fragments and extracted structures should stay tied to the underlying material whenever possible.

### Local First

Augment should remain useful offline or in controlled environments. Hosted AI can become an explicit later feature, but it should never be the only path.

### XanaNode Compatibility

Anything Augment exports should be shaped so the rest of the XanaNode stack can validate, mount, compare, and publish it.

## Development

This repo currently contains:

- `artifacts/api-server` - the headless Augment service and CLI
- `artifacts/augment` - the browser UI that talks to the same local service
- `lib/api-client-react`, `lib/api-zod`, `lib/db` - local support libraries

Run as a desktop app like Studio:

```bash
pnpm install
npm run dev
```

If you only want one side:

```bash
npm run dev:api
npm run dev:web
```

If you want Augment without the GUI, run the headless service directly:

```bash
pnpm install
npm run start:service
```

That starts the local HTTP service without Electron. Studio or any other XanaNode tool can talk to the same API instead of embedding a second intake interface.

There is also a headless CLI:

```bash
npm run cli -- serve --port 8788
npm run cli -- ingest --title "Bush essay" --source-type url --source-url "https://www.theatlantic.com/magazine/archive/1945/07/as-we-may-think/303881/" --accept-nodes --suggest-relationships --json
npm run cli -- export --session 1 --out ./tmp/bush.substrate
```

`export` can write either:

- a gzip-wrapped `.substrate` archive for Workspace / Studio / Mobile
- a plain JSON envelope with `--format json`

The export path now goes through real XanaNode substrate records and validates them through Core before they are handed off.

## Headless Service Contract

The browser UI is only one client of the Augment service. The service itself is the stable intake layer.

Useful routes:

- `GET /api/healthz`
- `GET /api/sessions`
- `POST /api/sessions`
- `POST /api/sessions/:id/extract`
- `GET /api/sessions/:id/candidates`
- `PATCH /api/candidates/:candidateId`
- `POST /api/sessions/:id/suggest-relationships`
- `POST /api/sessions/:id/bulk-review`
- `GET /api/sessions/:id/substrate`

The intended model is:

1. Another tool creates a session.
2. Augment extracts node and relationship candidates.
3. The caller reviews or bulk-accepts them.
4. The caller exports the accepted result as validated XanaNode substrate data.

That means Studio does not need a second copy of Augment's logic. It can either call the local HTTP service or shell out to the CLI and stay on the same substrate rules as every other client.

If you are using PowerShell, set the port before starting dev:

```powershell
$env:PORT = "8080"
npm run dev
```


pm run dev` now launches Augment through an Electron shell and starts the same local backend for you.

If you only want the local backend:

```powershell
$env:PORT = "8080"
npm run dev:api
```

The Vite app now defaults to ordinary local settings instead of a hosted workspace environment contract.

## Lineage

The name points back to Douglas Engelbart's work on augmenting human intellect. Augment belongs in the same broader lineage as Bush, Engelbart, Nelson, and the rest of the XanaNode canonical trail around structured, durable knowledge.

## Contextual intake and dataset conversion

See [Contextual intake and RAG interchange](CONTEXT-AND-INTERCHANGE.md) for the current implementation, CLI commands, preservation contract, tests and limits.
