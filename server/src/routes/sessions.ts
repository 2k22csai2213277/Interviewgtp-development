import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  abandonSession,
  answerSessionQuestion,
  completeSession,
  createSession,
  getActiveMatchingSession,
  getSession,
  getSessionResults,
  getSessionStatus,
  listSessions,
  retrySessionScorecard
} from "../controllers/sessionController";
import { sessionMutationLimiter } from "../middleware/rateLimiter";

const router = Router();
router.use(authMiddleware);

router.post("/", sessionMutationLimiter, createSession);
router.get("/", listSessions);
router.get("/active-match", getActiveMatchingSession);
router.get("/:id", getSession);
router.get("/:id/status", getSessionStatus);
router.post("/:id/answer", sessionMutationLimiter, answerSessionQuestion);
router.patch("/:id/complete", sessionMutationLimiter, completeSession);
router.patch("/:id/abandon", sessionMutationLimiter, abandonSession);
router.post("/:id/scorecard/retry", sessionMutationLimiter, retrySessionScorecard);
router.get("/:id/results", getSessionResults);

export default router;
