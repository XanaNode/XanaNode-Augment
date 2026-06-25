# XanaNode Augment

A document-to-knowledge-structure prototype: paste or fetch source documents, trigger AI extraction of XanaNode-compatible knowledge nodes, review suggestions in a human queue, and export accepted nodes as XanaNode substrate records.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080, proxied at `/api`)
- `pnpm --filter @workspace/augment run dev` — run the frontend (React+Vite, proxied at `/`)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5 (port 8080)
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- AI: Anthropic Claude Sonnet via Replit AI Integration (`lib/integrations-anthropic-ai`)
- API codegen: Orval (from `lib/api-spec/openapi.yaml`)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — source of truth for all API contracts
- `lib/db/src/schema/` — Drizzle schema (sessions.ts, candidates.ts)
- `lib/api-zod/src/generated/` — Orval-generated Zod schemas (do not edit)
- `lib/api-client-react/src/generated/` — Orval-generated React Query hooks (do not edit)
- `artifacts/api-server/src/routes/sessions.ts` — all session + candidate + substrate routes
- `artifacts/api-server/src/routes/candidates.ts` — PATCH candidate route
- `artifacts/api-server/src/lib/extractor.ts` — Anthropic AI extraction logic
- `artifacts/augment/src/` — React frontend (pages, components, theme)

## Architecture decisions

- Contract-first: OpenAPI spec → Orval generates both Zod validators and React Query hooks. Never write raw fetch calls.
- Orval collision rule: endpoints with BOTH path params AND query params generate colliding types in Orval. Keep query params off such endpoints; filter client-side instead.
- AI extraction is synchronous in the POST `/sessions/:id/extract` handler (long-poll OK for prototype; background queue if needed later).
- Substrate export uses namespace `xananode.augment` throughout — node IDs: `xananode.augment:type/slug`, rel IDs: `xananode.augment:relationship/…`, manifest namespace + built_by both set to `xananode.augment`.
- `refreshSessionCounts()` is exported from sessions.ts and imported by candidates.ts to keep `candidateCount`/`acceptedCount`/`rejectedCount` columns in sync after each review action.

## Product

- **Workbench (dashboard)**: Overview stats (sessions, candidates, accepted, rejected nodes) + recent sessions list + top node types.
- **Reading Table**: Browse and search all sessions with status indicators.
- **New Analysis**: Create a session by pasting text or providing a URL; triggers AI extraction immediately on submit.
- **Session Workspace**: Split-view with source text on the left and the review queue on the right. Accept/reject individual candidates, bulk accept/reject by kind.
- **Substrate view**: Inspect and export accepted nodes as XanaNode-compatible JSON.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Do not run codegen after adding path+query params to the same endpoint — Orval generates colliding TypeScript identifiers.
- `FormLabel` from shadcn/ui must always be inside a `<FormField>` — use a plain `<label>` when outside form context.
- The Anthropic integration env vars are `AI_INTEGRATIONS_ANTHROPIC_BASE_URL` and `AI_INTEGRATIONS_ANTHROPIC_API_KEY` (managed by Replit, not `.env`).

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
- XanaNode reference: github.com/kingc95/XanaNode-core-sdk and XanaNode-workspace
