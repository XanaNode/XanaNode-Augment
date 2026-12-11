import identityRouter from "./identity";
import { Router, type IRouter } from "express";
import healthRouter from "./health";
import sessionsRouter from "./sessions";
import candidatesRouter from "./candidates";

const router: IRouter = Router();

router.use(healthRouter);
router.use(identityRouter);
router.use(sessionsRouter);
router.use(candidatesRouter);

export default router;
