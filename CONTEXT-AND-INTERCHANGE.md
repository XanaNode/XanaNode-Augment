# Contextual intake and RAG interchange

Implemented December 9, 2026. This is the first supported implementation slice, not universal format support.

## Intake and relationship suggestions

The normal service combines GLiNER2 entities with schema event candidates instead of replacing the latter. GLiNER2 receives overlapping chunks rather than only the first 100,000 characters; chunk-relative offsets are rebased, overlap duplicates removed, and Python offsets are emitted as UTF-16 code units. A failed model chunk falls back to schema extraction rather than returning a partial model result. Model loading still occurs for each chunk; a persistent worker is future work.

Plain extracted text is segmented without collapsing its offsets. HTML paragraph boundaries survive extraction; navigation/footer/aside markup is excluded from analysis and the raw HTML is retained in the session snapshot. This is heuristic HTML processing, not a complete DOM/layout parser. PDFs retain extracted line breaks. Page-layout, table and caption-aware preprocessing is not yet implemented. Original uploaded input is retained on the session for repeat extraction. Existing historical sessions without an original input snapshot cannot be reconstructed retroactively.

Relationship suggestions use original session text and accepted node identities. Supported explicit predicates cover authorship, co-authorship, collaboration, purchase, and influence. Same-session adjacency and mere title overlap no longer generate authorship/support/definition relationships. The schema extractor creates proposed events with mentions, not invented subject/object roles. Repeated mention evidence is retained, and domain-specific Adams/Pink Floyd label overrides are removed.

All suggestions remain pending. Evidence contains exact source text, offsets, source text hash, endpoint mentions, predicate, surrounding paragraph, and sentence-level assertion status. Uncertainty, negation and attribution are conservative review cues, not a complete grammatical parser. Coreference, implicit relations, nested clauses, temporal reasoning and cross-document entity resolution still require review or a later extractor. Confidence numbers are heuristics, not calibrated probabilities.

Accepted relationship evidence travels under `metadata.augment`; the Protocol and Core fallback relationship schemas now permit a metadata object. Consumers must inspect assertion qualifications rather than treating a denied or hypothetical proposition as an unconditional fact. Arbitrary unknown metadata must survive conversions. Existing downloaded canonical packages are not automatically rewritten by this source-code change.

## JSONL adapters (CLI)

Run from XanaNode-Augment:

```powershell
node interchange/cli.mjs import input.jsonl imported.json documents
node interchange/cli.mjs import questions.jsonl questions.json qa
node interchange/cli.mjs export imported.json restored.jsonl original
node interchange/cli.mjs export imported.json documents.jsonl documents
node interchange/cli.mjs workspace imported.json new-workspace
node interchange/cli.mjs pack new-workspace exported.substrate
```

Commands refuse to replace existing output files. The importer accepts UTF-8 JSONL objects. Document text can be `text`, `page_content`, or `pageContent`. QA rows require string `question` and `answer` fields. Arrays or alternate answer schemas require a mapping adapter; they are not guessed.

Original IDs, nested metadata, embeddings, unknown columns, original rows, and original JSONL are retained. Duplicate IDs are rejected. Document/parent links resolve by original identity, with missing targets recorded explicitly. Chunks become fragments anchored to the versioned input dataset and exact row/field; supplied document-parent links are kept separately. This does not claim a character offset in a parent document that the dataset never supplied.

`original` export restores the exact imported JSONL string and checks its hash. It deliberately does not apply subsequent graph edits to original rows. `documents` export produces a retrieval-friendly projection plus a full graph sidecar and an explicit loss report. The sidecar is necessary for review records, relationships and extensions not expressible in plain document rows. Embeddings are preserved as supplied data; compatibility across models, vector stores or dimensions is not inferred.

The generated workspace can be opened/exported by Core. The `assets/rag-interchange.json` file preserves the interchange bundle and original dataset through native archive export/import. This workflow is CLI-only; no new import UI, Parquet adapter, vector-store connector or Hugging Face network loader is included yet.

## Verification

From XanaNode-Master:

```powershell
node scripts/test-augment-context.mjs
node scripts/test-augment-endpoints.mjs
```

These tests execute current preprocessing/schema/context modules and actual service orchestration with in-memory dependencies. They cover explicit co-authorship, passive voice, negation, uncertainty, duplicate names, repeated mentions, offsets, long-input chunk coverage, preservation of event candidates, pending status, duplicate suppression, Protocol validation, document/QA JSONL, extension retention, missing parents, and native source archive round trips.

The real saved Adams biography example is in `examples/rag-interchange`: nine rows, a restored JSONL, Protocol validation report, native workspace and `.substrate`. It is reused historical data, not a new model inference.

Initial slice: 53 Core basic/query/preservation tests passed, while model execution was blocked by missing runtime dependencies. The repair below subsequently verifies actual service/model execution. A full application build and full TypeScript type-check are still not claimed.

## Runtime repair and evidence retrieval (December 2026)

The moved `.g2` environment referenced a missing system Python. `scripts/setup-augment-runtime.ps1` restores a workspace-local Python 3.13.2 runtime, verifies the download hash, imports the existing GLiNER dependencies, and writes `XanaNode-Augment/.local/gliner2-runtime.json`. Explicit `XANANODE_GLINER2_PYTHON` still takes precedence. This repair script requires the existing `.g2` packages; it is not a complete fresh install.

Model files are cached under the master `.runtimes/huggingface` directory (override with `HF_HOME`). Set `XANANODE_REQUIRE_GLINER2=1` for evaluation or other runs where a failed model must stop ingestion instead of using heuristics. Ordinary fallback now marks evidence `extractionMode: schema_fallback` and `needsReview: true`. A successful empty model result does not trigger fallback.

The real model now returns confidence scores and exact UTF-16 source spans. It proposes general `works_for`, `located_in`, `part_of`, `owns`, `depends_on`, `requires`, `uses`, and `authored` relationships. Only literal endpoints within one source sentence are connected. Ambiguous identities and unsupported spans are rejected. Predictions remain pending, unverified suggestions with source quotations and qualification flags; model confidence is not factual verification. Unsupported relation vocabulary remains visible as Core validation warnings.

When GLiNER succeeds, capitalized-word heuristic entities are not merged back into its output. Heuristic event candidates are retained, and event links require resolved recognized endpoints. In fallback mode, Markdown headings are concepts rather than guessed people.

Core now exports `buildEvidenceIndex` and `retrieveEvidence` from `@xananode/core/retrieval`. Both flat and graph modes share the complete record index. Answer context contains deduplicated source passages rather than slices of serialized JSON. Graph mode uses typed Core traversal and can retrieve neighbors with zero query-token overlap. It reserves space for direct evidence, limits repeated sources, and excludes unreviewed edges unless explicitly enabled; rejected edges are always excluded. Records and traversal traces returned alongside `context` are audit metadata, not part of its token budget.

Pass `countTokens` from the answer model's tokenizer for exact packing. The default counts the UTF-8 bytes of the complete rendered context as a conservative token bound; it does not pretend bytes are exact tokens.

```js
import {buildEvidenceIndex, retrieveEvidence} from '@xananode/core/retrieval';
const index = buildEvidenceIndex(substrate);
const result = retrieveEvidence(index, question, {
  mode: 'graph', k: 5, maxPerSource: 2, hops: 1,
  maxTokens: 2048, countTokens: text => tokenizer.encode(text).length
});
// result.context is bounded; result.records and result.traversals are separate audit data.
```

The original `experiments/ragbench` pilot and results are preserved. Its original extraction/Core source snapshot is under `frozen-code`; its old evaluation guard deliberately rejects the now-modified live implementation. `experiments/ragbench-v2` is a development repair run. Reusing the previous 48 questions is diagnostic only, not a fresh held-out result.


## Cross-source identity review

New extractions compare eligible records with accepted records in other Augment intake sessions. The review workspace has a **Connections to existing records** panel. Matching names/recorded aliases, explicit identifiers, and plausible organization abbreviations create `possible_match` candidates; shared source-context words are displayed as clues, not proof. Conflicting explicit identifiers or different node types prevent automatic suggestions. A same-name match does not establish identity. This version searches the local Augment store, not arbitrary unopened substrates on disk.

Both source excerpts and import titles remain visible. Users can change the target record, add reasoning, confirm `same_entity`, retain an explicitly uncertain `possible_match`, dismiss, or undo. Both endpoint records must be accepted before a link can be approved. Cross-source suggestions are excluded from ordinary bulk acceptance and the generic candidate-review endpoint. No records are merged and no `supports`/`contradicts` claims are inferred. Dismissals survive rescans. Editing identity-relevant record fields invalidates accepted identity links for renewed review.

Exports include reviewed connected sources in either direction, with original source text and `derived_from` provenance. Candidate export IDs now use the persistent store candidate ID instead of a title slug, avoiding duplicate-name collisions and rename drift; previously exported files are not migrated or rewritten. Import the new export as a new snapshot when comparing with older slug-based exports. Review history stays with each link. Removing approval affects subsequent exports, not immutable prior snapshots.

Core retrieves evidence across confirmed links. `possible_match` and `disputed_identity` do not participate in normal retrieval, even if a user approved keeping the uncertainty or `includeUnreviewed` is set. Exploratory callers must explicitly set `includeUncertainIdentity:true`. A confirmed link supports navigation, not the truth of either source's claims.

API: GET/POST `/api/sessions/:id/identity-suggestions`; PATCH `/api/identity-suggestions/:id` with `decision` (`same_entity`, `possible_match`, `rejected`, `pending`), optional `targetId`, and optional `note`. POST rescans without recreating reviewed/dismissed pairs. Review records include both source IDs and hashes, evidence excerpts, match reasons, and timestamped decisions. This single-user local store records decisions, not authenticated reviewer identities.
## Verification — December 11, 2026

Verified with Node 24.22.1 and the configured workspace dependencies:
- Full `pnpm run build`: library and application TypeScript checks, API/CLI bundles, and Vite production build passed. Set `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false` to use the already installed dependencies; this avoids an unrelated automatic Electron reinstall.
- Master workspace tests: context/interchange, endpoint resolution, cross-source identity review, model contract, and real GLiNER extraction passed.
- Identity tests cover HTTP review, conflicts, aliases, concurrent deduplication, exclusion from bulk acceptance, export/source recovery, uncertain traversal, undo and dismissal.
- Build warnings: two existing UI component sourcemap warnings and a frontend chunk above 500 kB. Neither stopped the build.

This is a source release. No hosted Augment deployment or desktop installer is produced by pushing this repository. The Python model runtime and Core remain external runtime dependencies.
