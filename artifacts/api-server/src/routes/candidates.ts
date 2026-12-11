import { isIdentitySuggestion } from "../lib/identity-suggestions";
import { Router, type IRouter } from "express";
import {
  UpdateCandidateParams,
  UpdateCandidateBody,
  UpdateCandidateResponse,
} from "@workspace/api-zod";
import { getCandidate, updateCandidate } from "../lib/local-store";
import { ser } from "../lib/serialize";
import { refreshSessionCounts } from "../lib/substrate-service";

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

  const existing = await getCandidate(params.data.candidateId);

  if (!existing) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  if (isIdentitySuggestion(existing)) { res.status(400).json({error:"Use the identity review panel to review this match individually"}); return; }

  const updateData: Record<string, unknown> = {};
  if (body.data.status !== undefined) updateData.status = body.data.status;
  if (body.data.nodeType !== undefined) updateData.nodeType = body.data.nodeType;
  if (body.data.title !== undefined) updateData.title = body.data.title;
  if (body.data.summary !== undefined) updateData.summary = body.data.summary;
  if (body.data.reviewNote !== undefined)
    updateData.reviewNote = body.data.reviewNote;

  const updated = await updateCandidate(params.data.candidateId, updateData);

  if (!updated) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  await refreshSessionCounts(existing.sessionId);

  res.json(UpdateCandidateResponse.parse(ser(updated)));
});

export default router;
