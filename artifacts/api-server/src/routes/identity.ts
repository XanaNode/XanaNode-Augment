import { Router } from "express";
import {
  listAllCandidates,
  listSessions,
  getSession,
} from "../lib/local-store";
import {
  suggestCrossSourceIdentities,
  reviewIdentity,
  isIdentitySuggestion,
} from "../lib/identity-suggestions";
import { refreshSessionCounts } from "../lib/substrate-service";
const router = Router();
router.get("/sessions/:id/identity-suggestions", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!(await getSession(id))) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    const all = await listAllCandidates();
    res.json({
      suggestions: all.filter(
        (c) => c.sessionId === id && isIdentitySuggestion(c),
      ),
      records: all
        .filter(
          (c) =>
            c.kind === "node" &&
            (c.sessionId === id || c.status === "accepted"),
        )
        .map(
          ({
            id,
            sessionId,
            title,
            nodeType,
            summary,
            sourceFragment,
            status,
          }) => ({
            id,
            sessionId,
            title,
            nodeType,
            summary,
            sourceFragment,
            status,
          }),
        ),
      sessions: (await listSessions()).map(({ id, title, sourceUrl }) => ({
        id,
        title,
        sourceUrl,
      })),
    });
  } catch (e) {
    res.status(400).json({ error: String(e) });
  }
});
router.post("/sessions/:id/identity-suggestions", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const added = await suggestCrossSourceIdentities(id);
    await refreshSessionCounts(id);
    res.json({ added: added.length });
  } catch (e) {
    res.status(400).json({ error: String(e) });
  }
});
router.patch("/identity-suggestions/:id", async (req, res) => {
  try {
    if (
      typeof req.body?.decision !== "string" ||
      (req.body.targetId !== undefined &&
        !Number.isSafeInteger(req.body.targetId)) ||
      (req.body.note !== undefined && typeof req.body.note !== "string")
    )
      throw Error("Invalid review fields");
    const updated = await reviewIdentity(Number(req.params.id), req.body);
    await refreshSessionCounts(updated!.sessionId);
    res.json(updated);
  } catch (e) {
    res.status(400).json({ error: String(e) });
  }
});
export default router;
