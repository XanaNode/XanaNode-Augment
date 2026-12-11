import { isIdentitySuggestion } from "../lib/identity-suggestions";
import { Router, type IRouter } from "express";
import {
  CreateSessionBody,
  GetSessionParams,
  DeleteSessionParams,
  ExtractCandidatesParams,
  ListCandidatesParams,
  GetSessionStatsParams,
  GetSubstrateParams,
  BulkReviewParams,
  BulkReviewBody,
  SuggestRelationshipsParams,
  GetSessionResponse,
  ListSessionsResponse,
  ExtractCandidatesResponse,
  ListCandidatesResponse,
  GetSessionStatsResponse,
  GetSubstrateResponse,
  BulkReviewResponse,
  SuggestRelationshipsResponse,
  GetOverviewStatsResponse,
} from "@workspace/api-zod";
import {
  createSession,
  deleteSession,
  getSession,
  listAllCandidates,
  listSessionCandidates,
  listSessions,
} from "../lib/local-store";
import { logger } from "../lib/logger";
import { ser } from "../lib/serialize";
import {
  buildAcceptedSessionEnvelope,
  extractCandidatesForSession,
  refreshSessionCounts,
  suggestRelationshipsForSession
} from "../lib/substrate-service";

const router: IRouter = Router();

router.get("/sessions", async (_req, res): Promise<void> => {
  const sessions = await listSessions();
  res.json(ListSessionsResponse.parse(ser(sessions)));
});

router.post("/sessions", async (req, res): Promise<void> => {
  const parsed = CreateSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const sourceText = parsed.data.sourceText?.trim();
  const sourceUrl = parsed.data.sourceUrl?.trim();

  try {
    const session = await createSession({
      title: parsed.data.title,
      sourceType: parsed.data.sourceType,
      sourceText: sourceText && sourceText.length > 0 ? sourceText : null,
      sourceUrl: sourceUrl && sourceUrl.length > 0 ? sourceUrl : null,
    });

    res.status(201).json(GetSessionResponse.parse(ser(session)));
  } catch (err) {
    const errorRecord = err as Record<string, unknown>;
    const message = err instanceof Error ? err.message : "Failed to create session";
    const code = typeof errorRecord.code === "string" ? errorRecord.code : undefined;
    const detail = typeof errorRecord.detail === "string" ? errorRecord.detail : undefined;
    const constraint = typeof errorRecord.constraint === "string" ? errorRecord.constraint : undefined;
    const table = typeof errorRecord.table === "string" ? errorRecord.table : undefined;

    logger.error({ err, code, detail, constraint, table }, "Failed to create session");
    res.status(500).json({
      error: message,
      code,
      detail,
      constraint,
      table,
    });
  }
});

router.get("/sessions/:id", async (req, res): Promise<void> => {
  const params = GetSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const session = await getSession(params.data.id);
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  res.json(GetSessionResponse.parse(ser(session)));
});

router.delete("/sessions/:id", async (req, res): Promise<void> => {
  const params = DeleteSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const session = await deleteSession(params.data.id);

  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  res.sendStatus(204);
});

router.post("/sessions/:id/extract", async (req, res): Promise<void> => {
  const params = ExtractCandidatesParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const session = await getSession(params.data.id);
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  try {
    const extraction = await extractCandidatesForSession(params.data.id);

    res.json(
      ExtractCandidatesResponse.parse({
        extractedCount: extraction.extractedCount,
        message: extraction.message,
      })
    );
  } catch (err) {
    req.log.error({ err }, "Extraction failed");
    res.status(500).json({ error: err instanceof Error ? err.message : "Extraction failed" });
  }
});

router.get("/sessions/:id/candidates", async (req, res): Promise<void> => {
  const params = ListCandidatesParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const candidates = await listSessionCandidates(params.data.id);

  res.json(ListCandidatesResponse.parse(ser(candidates)));
});

router.get("/sessions/:id/stats", async (req, res): Promise<void> => {
  const params = GetSessionStatsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const allCandidates = await listSessionCandidates(params.data.id);

  const total = allCandidates.length;
  const pending = allCandidates.filter((candidate) => candidate.status === "pending").length;
  const accepted = allCandidates.filter((candidate) => candidate.status === "accepted").length;
  const rejected = allCandidates.filter((candidate) => candidate.status === "rejected").length;

  const nodeTypeCounts = new Map<string, number>();
  const kindCounts = new Map<string, number>();

  for (const candidate of allCandidates) {
    if (candidate.nodeType) {
      nodeTypeCounts.set(candidate.nodeType, (nodeTypeCounts.get(candidate.nodeType) ?? 0) + 1);
    }
    kindCounts.set(candidate.kind, (kindCounts.get(candidate.kind) ?? 0) + 1);
  }

  res.json(
    GetSessionStatsResponse.parse({
      total,
      pending,
      accepted,
      rejected,
      byNodeType: Array.from(nodeTypeCounts.entries()).map(([type, count]) => ({ type, count })),
      byKind: Array.from(kindCounts.entries()).map(([type, count]) => ({ type, count })),
    })
  );
});

router.get("/sessions/:id/substrate", async (req, res): Promise<void> => {
  const params = GetSubstrateParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const session = await getSession(params.data.id);
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  try {
    const envelope = await buildAcceptedSessionEnvelope(params.data.id);
    const nodes = envelope.nodes.map((node) => ({
      id: node.id,
      type: node.type,
      title: node.title,
      summary: node.summary ?? null,
      sourceFragment: node.source_fragment ?? null,
    }));
    const relationships = envelope.relationships.map((relationship) => ({
      id: relationship.id,
      type: relationship.type,
      from: relationship.source,
      to: relationship.target,
      title: relationship.summary || relationship.type || "related_to",
    }));

    res.json(
      GetSubstrateResponse.parse({
        sessionId: session.id,
        sessionTitle: session.title,
        exportedAt: new Date().toISOString(),
        nodes,
        relationships,
      })
    );
  } catch (err) {
    req.log.error({ err, sessionId: params.data.id }, "Failed to export session substrate");
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to export session substrate"
    });
  }
});

router.post("/sessions/:id/bulk-review", async (req, res): Promise<void> => {
  const params = BulkReviewParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const body = BulkReviewBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }

  const pending = await listSessionCandidates(params.data.id);

  const toUpdate = pending.filter(
    (candidate) =>
      candidate.status === "pending" && !isIdentitySuggestion(candidate) &&
      (body.data.kindFilter == null || candidate.kind === body.data.kindFilter)
  );

  let updatedCount = 0;
  if (toUpdate.length > 0) {
    for (const candidate of toUpdate) {
      await (await import("../lib/local-store")).updateCandidate(candidate.id, { status: body.data.status });
    }
    updatedCount = toUpdate.length;
  }

  await refreshSessionCounts(params.data.id);
  res.json(BulkReviewResponse.parse({ updatedCount }));
});

router.post("/sessions/:id/suggest-relationships", async (req, res): Promise<void> => {
  const params = SuggestRelationshipsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  try {
    const suggested = await suggestRelationshipsForSession(params.data.id);
    res.json(
      SuggestRelationshipsResponse.parse({
        extractedCount: suggested.extractedCount,
        message: suggested.message,
      })
    );
  } catch (err) {
    req.log.error({ err }, "Relationship suggestion failed");
    res.status(500).json({ error: err instanceof Error ? err.message : "Relationship suggestion failed" });
  }
});

router.get("/stats/overview", async (_req, res): Promise<void> => {
  const sessions = await listSessions();
  const totalSessions = sessions.length;
  const allCandidates = await listAllCandidates();
  const totalCandidates = allCandidates.length;
  const totalAccepted = allCandidates.filter((candidate) => candidate.status === "accepted").length;
  const totalRejected = allCandidates.filter((candidate) => candidate.status === "rejected").length;

  const nodeTypeCounts = new Map<string, number>();
  for (const candidate of allCandidates.filter((entry) => entry.status === "accepted" && entry.nodeType)) {
    nodeTypeCounts.set(candidate.nodeType!, (nodeTypeCounts.get(candidate.nodeType!) ?? 0) + 1);
  }

  const topNodeTypes = Array.from(nodeTypeCounts.entries())
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  res.json(
    GetOverviewStatsResponse.parse({
      totalSessions,
      totalCandidates,
      totalAccepted,
      totalRejected,
      recentSessions: ser(sessions.slice(0, 5)),
      topNodeTypes,
    })
  );
});

export default router;
