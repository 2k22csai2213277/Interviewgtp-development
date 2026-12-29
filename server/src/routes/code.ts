import { Router } from "express";
import { z } from "zod";
import { authMiddleware } from "../middleware/authMiddleware";
import { asyncHandler } from "../middleware/errorHandler";
import { codeRunLimiter } from "../middleware/rateLimiter";
import { executeCode, getAvailableLanguages } from "../services/codeRunner";

const router = Router();
router.use(authMiddleware);

const runSchema = z.object({
  language: z.enum(["typescript", "javascript", "python", "sql", "cpp", "c", "java", "go"]),
  code: z.string().min(1, "Code cannot be empty").max(32_000, "Code exceeds 32KB limit"),
  stdin: z.string().max(8_000).optional()
});

router.get(
  "/languages",
  asyncHandler(async (_req, res) => {
    const languages = await getAvailableLanguages();
    return res.json({ languages });
  })
);

router.post(
  "/run",
  codeRunLimiter,
  asyncHandler(async (req, res) => {
    const body = runSchema.parse(req.body);
    const result = await executeCode(body);
    return res.json({ result });
  })
);

export default router;
