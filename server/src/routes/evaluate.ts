import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import { evaluateLimiter } from "../middleware/rateLimiter";
import { evaluateController } from "../controllers/evaluateController";

const router = Router();

router.post("/", authMiddleware, evaluateLimiter, evaluateController);

export default router;
