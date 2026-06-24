---
name: Orval path+query param collision
description: Orval generates duplicate TypeScript identifiers when an endpoint has both path params and query params — how to avoid it.
---

**Rule:** Never add query parameters to an endpoint that already has path parameters in the OpenAPI spec for this project.

**Why:** Orval generates a TypeScript type for path params and a separate one for query params, both derived from the operationId. When both exist, the generated names collide and the TypeScript build fails with TS2308 / duplicate identifier errors.

**How to apply:** If you need to filter a resource that lives under a path param (e.g. `/sessions/{id}/candidates?status=pending`), omit the query param from the spec and filter client-side in the React component or server-side in a separate param-free route.
