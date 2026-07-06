import { Router, Response } from "express";
import { authenticate, requireTenant, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { listPendingAiReplies } from "../services/UnifiedAiReplyQueue";

const router = Router();
router.use(authenticate, requireTenant);

// GET /api/automation/pending-ai-replies — every channel's not-yet-used AI
// reply draft, merged into one approval queue (see UnifiedAiReplyQueue.ts).
router.get("/pending-ai-replies", asyncHandler(async (req: AuthRequest, res: Response) => {
  const data = await listPendingAiReplies(req.businessId!);
  return res.json({ success: true, data });
}));

export default router;
