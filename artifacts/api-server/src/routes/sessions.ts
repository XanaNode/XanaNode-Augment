import { Router, type IRouter } from "express";
import { eq, desc, sql, count } from "drizzle-orm";
import { db, sessionsTable, candidatesTable } from "@workspace/db";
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
import { extractCandidatesFromText, fetchUrlText, fetchWikipediaText, isWikipediaUrl, parsePdfText, fetchGithubText, suggestRelationshipsForNodes, type AcceptedNodeSummary } from "../lib/extractor";
import { extractCandidatesLocally } from "../lib/local-extractor";
import { ser } from "../lib/serialize";

const router: IRouter = Router();

router.get("/sessions", async (_req, res): Promise<void> => {
  const sessions = await db
    .select()
    .from(sessionsTable)
    .orderBy(desc(sessionsTable.createdAt));
  res.json(ListSessionsResponse.parse(ser(sessions)));
});

router.post("/sessions", async (req, res): Promise<void> => {
  const parsed = CreateSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [session] = await db
    .insert(sessionsTable)
    .values({
      title: parsed.data.title,
      sourceType: parsed.data.sourceType,
      sourceText: parsed.data.sourceText ?? null,
      sourceUrl: parsed.data.sourceUrl ?? null,
      status: "pending",
    })
    .returning();

  res.status(201).json(GetSessionResponse.parse(ser(session)));
});

router.get("/sessions/:id", async (req, res): Promise<void> => {
  const params = GetSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [session] = await db
    .select()
    .from(sessionsTable)
    .where(eq(sessionsTable.id, params.data.id));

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

  const [session] = await db
    .delete(sessionsTable)
    .where(eq(sessionsTable.id, params.data.id))
    .returning();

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

  const [session] = await db
    .select()
    .from(sessionsTable)
    .where(eq(sessionsTable.id, params.data.id));

  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  await db
    .update(sessionsTable)
    .set({ status: "extracting" })
    .where(eq(sessionsTable.id, params.data.id));

  try {
    let text = session.sourceText ?? "";

    if (session.sourceType === "url" && session.sourceUrl) {
      text = isWikipediaUrl(session.sourceUrl)
        ? await fetchWikipediaText(session.sourceUrl)
        : await fetchUrlText(session.sourceUrl);
      await db
        .update(sessionsTable)
        .set({ sourceText: text })
        .where(eq(sessionsTable.id, params.data.id));
    } else if (session.sourceType === "pdf" && session.sourceText) {
      text = await parsePdfText(session.sourceText);
      await db
        .update(sessionsTable)
        .set({ sourceText: text })
        .where(eq(sessionsTable.id, params.data.id));
    } else if (session.sourceType === "github" && session.sourceUrl) {
      text = await fetchGithubText(session.sourceUrl);
      await db
        .update(sessionsTable)
        .set({ sourceText: text })
        .where(eq(sessionsTable.id, params.data.id));
    }

    if (!text.trim()) {
      await db
        .update(sessionsTable)
        .set({ status: "failed" })
        .where(eq(sessionsTable.id, params.data.id));
      res.status(400).json({ error: "No source text to extract from" });
      return;
    }

    const rawKey = (req.headers["x-api-key"] as string | undefined)?.trim();
    const useAi = rawKey === "replit" || (rawKey && rawKey.startsWith("sk-"));
    const userApiKey = rawKey && rawKey !== "replit" ? rawKey : undefined;
    const extracted = useAi
      ? await extractCandidatesFromText(text, userApiKey)
      : extractCandidatesLocally(text);

    const nodeCandidates = extracted.filter((c) => c.kind === "node");
    const relCandidates = extracted.filter((c) => c.kind === "relationship");

    let insertedNodes: { id: number; title: string }[] = [];

    if (nodeCandidates.length > 0) {
      insertedNodes = await db
        .insert(candidatesTable)
        .values(
          nodeCandidates.map((c) => ({
            sessionId: params.data.id,
            kind: "node" as const,
            nodeType: c.nodeType ?? "concept",
            title: c.title,
            summary: c.summary ?? null,
            sourceFragment: c.sourceFragment ?? null,
            confidence: c.confidence,
            status: "pending" as const,
          }))
        )
        .returning({ id: candidatesTable.id, title: candidatesTable.title });
    }

    const titleToId = new Map(insertedNodes.map((n) => [n.title, n.id]));

    const validRels = relCandidates.filter(
      (c) =>
        c.fromTitle &&
        c.toTitle &&
        titleToId.has(c.fromTitle) &&
        titleToId.has(c.toTitle)
    );

    if (validRels.length > 0) {
      await db.insert(candidatesTable).values(
        validRels.map((c) => ({
          sessionId: params.data.id,
          kind: "relationship" as const,
          relationshipType: c.relationshipType ?? "related_to",
          title: c.title,
          summary: c.summary ?? null,
          sourceFragment: c.sourceFragment ?? null,
          confidence: c.confidence,
          status: "pending" as const,
          fromCandidateId: titleToId.get(c.fromTitle!) ?? null,
          toCandidateId: titleToId.get(c.toTitle!) ?? null,
        }))
      );
    }

    const totalExtracted = nodeCandidates.length + validRels.length;

    await db
      .update(sessionsTable)
      .set({
        status: "ready",
        candidateCount: totalExtracted,
        acceptedCount: 0,
        rejectedCount: 0,
      })
      .where(eq(sessionsTable.id, params.data.id));

    res.json(
      ExtractCandidatesResponse.parse({
        extractedCount: totalExtracted,
        message: `Extracted ${nodeCandidates.length} nodes and ${validRels.length} relationships`,
      })
    );
  } catch (err) {
    req.log.error({ err }, "Extraction failed");
    await db
      .update(sessionsTable)
      .set({ status: "failed" })
      .where(eq(sessionsTable.id, params.data.id));
    res.status(500).json({ error: "Extraction failed" });
  }
});

router.get("/sessions/:id/candidates", async (req, res): Promise<void> => {
  const params = ListCandidatesParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const candidates = await db
    .select()
    .from(candidatesTable)
    .where(eq(candidatesTable.sessionId, params.data.id))
    .orderBy(candidatesTable.createdAt);

  res.json(ListCandidatesResponse.parse(ser(candidates)));
});

router.get("/sessions/:id/stats", async (req, res): Promise<void> => {
  const params = GetSessionStatsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const allCandidates = await db
    .select()
    .from(candidatesTable)
    .where(eq(candidatesTable.sessionId, params.data.id));

  const total = allCandidates.length;
  const pending = allCandidates.filter((c) => c.status === "pending").length;
  const accepted = allCandidates.filter((c) => c.status === "accepted").length;
  const rejected = allCandidates.filter((c) => c.status === "rejected").length;

  const nodeTypeCounts = new Map<string, number>();
  const kindCounts = new Map<string, number>();

  for (const c of allCandidates) {
    if (c.nodeType) {
      nodeTypeCounts.set(c.nodeType, (nodeTypeCounts.get(c.nodeType) ?? 0) + 1);
    }
    kindCounts.set(c.kind, (kindCounts.get(c.kind) ?? 0) + 1);
  }

  res.json(
    GetSessionStatsResponse.parse({
      total,
      pending,
      accepted,
      rejected,
      byNodeType: Array.from(nodeTypeCounts.entries()).map(([type, count]) => ({
        type,
        count,
      })),
      byKind: Array.from(kindCounts.entries()).map(([type, count]) => ({
        type,
        count,
      })),
    })
  );
});

router.get("/sessions/:id/substrate", async (req, res): Promise<void> => {
  const params = GetSubstrateParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [session] = await db
    .select()
    .from(sessionsTable)
    .where(eq(sessionsTable.id, params.data.id));

  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const acceptedCandidates = await db
    .select()
    .from(candidatesTable)
    .where(eq(candidatesTable.sessionId, params.data.id));

  const accepted = acceptedCandidates.filter((c) => c.status === "accepted");

  const nodes = accepted
    .filter((c) => c.kind === "node")
    .map((c) => ({
      id: `xananode.augment:node/${c.id}`,
      type: c.nodeType ?? "concept",
      title: c.title,
      summary: c.summary ?? null,
      sourceFragment: c.sourceFragment ?? null,
    }));

  const nodeIdMap = new Map(
    accepted.filter((c) => c.kind === "node").map((c) => [c.id, `xananode.augment:node/${c.id}`])
  );

  const relationships = accepted
    .filter(
      (c) =>
        c.kind === "relationship" &&
        c.fromCandidateId != null &&
        c.toCandidateId != null &&
        nodeIdMap.has(c.fromCandidateId!) &&
        nodeIdMap.has(c.toCandidateId!)
    )
    .map((c) => ({
      id: `xananode.augment:relationship/${c.id}`,
      type: c.relationshipType ?? "related_to",
      from: nodeIdMap.get(c.fromCandidateId!)!,
      to: nodeIdMap.get(c.toCandidateId!)!,
      title: c.title,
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

  const pending = await db
    .select()
    .from(candidatesTable)
    .where(eq(candidatesTable.sessionId, params.data.id));

  const toUpdate = pending.filter(
    (c) =>
      c.status === "pending" &&
      (body.data.kindFilter == null || c.kind === body.data.kindFilter)
  );

  let updatedCount = 0;
  if (toUpdate.length > 0) {
    for (const c of toUpdate) {
      await db
        .update(candidatesTable)
        .set({ status: body.data.status })
        .where(eq(candidatesTable.id, c.id));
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

  const acceptedNodes = await db
    .select()
    .from(candidatesTable)
    .where(eq(candidatesTable.sessionId, params.data.id));

  const accepted = acceptedNodes.filter(
    (c) => c.kind === "node" && c.status === "accepted" && c.nodeType
  );

  if (accepted.length < 2) {
    res.status(400).json({ error: "Need at least 2 accepted nodes to suggest relationships" });
    return;
  }

  // Delete stale pending relationship candidates so we start fresh
  const pendingRels = acceptedNodes.filter(
    (c) => c.kind === "relationship" && c.status === "pending"
  );
  for (const rel of pendingRels) {
    await db.delete(candidatesTable).where(eq(candidatesTable.id, rel.id));
  }

  const nodeSummaries: AcceptedNodeSummary[] = accepted.map((c) => ({
    id: c.id,
    title: c.title,
    nodeType: c.nodeType!,
    summary: c.summary,
  }));

  try {
    const rawKey2 = (req.headers["x-api-key"] as string | undefined)?.trim();
    const useAi2 = rawKey2 === "replit" || (rawKey2 && rawKey2.startsWith("sk-"));
    const userApiKey2 = rawKey2 && rawKey2 !== "replit" ? rawKey2 : undefined;
    const suggested = useAi2
      ? await suggestRelationshipsForNodes(nodeSummaries, userApiKey2)
      : [];

    if (suggested.length > 0) {
      await db.insert(candidatesTable).values(
        suggested.map((r) => ({
          sessionId: params.data.id,
          kind: "relationship" as const,
          relationshipType: r.relationshipType,
          title: r.title,
          summary: r.summary,
          sourceFragment: null,
          confidence: r.confidence,
          status: "pending" as const,
          fromCandidateId: r.fromId,
          toCandidateId: r.toId,
        }))
      );
    }

    await refreshSessionCounts(params.data.id);

    res.json(
      SuggestRelationshipsResponse.parse({
        extractedCount: suggested.length,
        message: `Suggested ${suggested.length} relationships between ${accepted.length} accepted nodes`,
      })
    );
  } catch (err) {
    req.log.error({ err }, "Relationship suggestion failed");
    res.status(500).json({ error: "Relationship suggestion failed" });
  }
});

router.get("/stats/overview", async (_req, res): Promise<void> => {
  const sessions = await db
    .select()
    .from(sessionsTable)
    .orderBy(desc(sessionsTable.createdAt));

  const totalSessions = sessions.length;
  const allCandidates = await db.select().from(candidatesTable);
  const totalCandidates = allCandidates.length;
  const totalAccepted = allCandidates.filter(
    (c) => c.status === "accepted"
  ).length;
  const totalRejected = allCandidates.filter(
    (c) => c.status === "rejected"
  ).length;

  const nodeTypeCounts = new Map<string, number>();
  for (const c of allCandidates.filter((c) => c.status === "accepted" && c.nodeType)) {
    nodeTypeCounts.set(c.nodeType!, (nodeTypeCounts.get(c.nodeType!) ?? 0) + 1);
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

async function refreshSessionCounts(sessionId: number) {
  const candidates = await db
    .select()
    .from(candidatesTable)
    .where(eq(candidatesTable.sessionId, sessionId));

  const total = candidates.length;
  const accepted = candidates.filter((c) => c.status === "accepted").length;
  const rejected = candidates.filter((c) => c.status === "rejected").length;

  await db
    .update(sessionsTable)
    .set({
      candidateCount: total,
      acceptedCount: accepted,
      rejectedCount: rejected,
    })
    .where(eq(sessionsTable.id, sessionId));
}

export { refreshSessionCounts };
export default router;
