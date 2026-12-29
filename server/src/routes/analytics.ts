import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  analyticsActivity,
  analyticsLeaderboard,
  analyticsScores,
  analyticsSkills,
  analyticsSummary,
  getDueReviews,
  markDueReviewsRead,
  weakAreas
} from "../controllers/analyticsController";

const router = Router();
router.use(authMiddleware);

router.get("/summary", analyticsSummary);
router.get("/skills", analyticsSkills);
router.get("/scores", analyticsScores);
router.get("/weak-areas", weakAreas);
router.get("/activity", analyticsActivity);
router.get("/leaderboard", analyticsLeaderboard);
router.get("/due-reviews", getDueReviews);
router.post("/due-reviews/read", markDueReviewsRead);

export default router;
