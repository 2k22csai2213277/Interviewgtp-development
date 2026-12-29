import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware";

const router = Router();

router.post("/transcribe", authMiddleware, (_req, res) => {
  return res.status(410).json({
    error: "Server transcription is disabled. Use the browser speech recognition flow in the Voice page."
  });
});

export default router;
