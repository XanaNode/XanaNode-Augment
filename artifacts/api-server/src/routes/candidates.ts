import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, candidatesTable } from "@workspace/db";
import {
  UpdateCandidateParams,
  UpdateCandidateBody,
  UpdateCandidateResponse,
} from "@workspace/api-zod";
import { refreshSessionCounts } from "./sessions";
import { ser } from "../lib/serialize";

const router: IRouter = Router();

router.patch("/candidates/:candidateId", async (req, res): Promise<void> => {
  const params = UpdateCandidateParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const body = UpdateCandidateBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }

  const [existing] = await db
    .select()
    .from(candidatesTable)
    .where(eq(candidatesTable.id, params.data.candidateId));

  if (!existing) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const updateData: Partial<typeof candidatesTable.$inferSelect> = {};
  if (body.data.status !== undefined) updateData.status = body.data.status;
  if (body.data.nodeType !== undefined) updateData.nodeType = body.data.nodeType;
  if (body.data.title !== undefined) updateData.title = body.data.title;
  if (body.data.summary !== undefined) updateData.summary = body.data.summary;
  if (body.data.reviewNote !== undefined)
    updateData.reviewNote = body.data.reviewNote;

  const [updated] = await db
    .update(candidatesTable)
    .set(updateData)
    .where(eq(candidatesTable.id, params.data.candidateId))
    .returning();

  await refreshSessionCounts(existing.sessionId);

  res.json(UpdateCandidateResponse.parse(ser(updated)));
});

export default router;
