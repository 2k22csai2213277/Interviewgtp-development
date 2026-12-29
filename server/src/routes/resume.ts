import { Router } from "express";
import multer from "multer";
import { authMiddleware } from "../middleware/authMiddleware";
import { deleteResume, listResumes, uploadResume } from "../controllers/resumeController";
import { resumeUploadLimiter } from "../middleware/rateLimiter";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

router.use(authMiddleware);
router.post("/upload", resumeUploadLimiter, upload.single("resume"), uploadResume);
router.get("/", listResumes);
router.delete("/:id", resumeUploadLimiter, deleteResume);

export default router;
