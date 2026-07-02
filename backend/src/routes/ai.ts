import { Router, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { authenticate, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { logger } from "../utils/logger";
import { AiService } from "../services/AiService";

const router = Router();
router.use(authenticate);

const generateSchema = z.object({
  reviewId:     z.string().optional(),
  reviewText:   z.string().min(1),
  rating:       z.number().min(1).max(5),
  reviewerName: z.string().min(1),
  tone:         z.enum(["professional","friendly","formal","luxury","hospitality","empathetic"]),
  businessName: z.string().optional(),
  instructions: z.string().optional(),
});

/** Read a settings section from DB, return parsed JSON or {} */
async function getSettingsSection(section: string): Promise<Record<string, string>> {
  const row = await prisma.settings.findFirst({ where: { businessId: null, section } });
  return row ? (JSON.parse(row.data) as Record<string, string>) : {};
}

// POST /api/ai/generate-reply
router.post("/generate-reply", asyncHandler(async (req: AuthRequest, res: Response) => {
  const parsed = generateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
  }

  const { reviewId, reviewText, rating, reviewerName, tone, instructions } = parsed.data;
  const start = Date.now();

  const { businessName: profileName, context: businessContext } = await AiService.buildBusinessContext();
  const businessName = parsed.data.businessName || profileName;

  const result = await AiService.generateReply({ reviewText, rating, reviewerName, tone, businessName, businessContext, instructions });
  const processingTime = (Date.now() - start) / 1000;

  if (reviewId) {
    await prisma.aiReplyHistory.create({
      data: {
        reviewId,
        generatedReply: result.reply,
        tone,
        model:          result.model,
        tokensUsed:     result.tokensUsed,
        processingTime,
        wasUsed:        false,
      },
    }).catch((_err: unknown) => logger.warn("Could not save AI history", { err: String(_err) }));
  }

  return res.json({
    success: true,
    data: {
      reply:          result.reply,
      tone,
      confidence:     0.92,
      processingTime,
      source:         result.source,
      tokensUsed:     result.tokensUsed,
    },
  });
}));

// POST /api/ai/mark-used
router.post("/mark-used", asyncHandler(async (req: AuthRequest, res: Response) => {
  const { aiReplyId } = req.body;
  if (!aiReplyId) return res.status(400).json({ success: false, error: "aiReplyId required" });
  await prisma.aiReplyHistory.update({ where: { id: aiReplyId }, data: { wasUsed: true } });
  return res.json({ success: true, message: "Reply marked as used" });
}));

// POST /api/ai/analyze-sentiment
router.post("/analyze-sentiment", asyncHandler(async (req: AuthRequest, res: Response) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ success: false, error: "Text required" });

  const positive = ["great","excellent","amazing","wonderful","fantastic","love","perfect","best","outstanding","exceptional","beautiful","superb"];
  const negative = ["bad","terrible","awful","horrible","worst","poor","disappointed","dirty","noisy","slow","rude","disgusting","unacceptable"];

  const lower = (text as string).toLowerCase();
  const pos = positive.filter(w => lower.includes(w)).length;
  const neg = negative.filter(w => lower.includes(w)).length;

  let sentiment = "NEUTRAL", score = 0.5;
  if (pos > neg) { sentiment = "POSITIVE"; score = Math.min(0.95, 0.5 + pos * 0.1); }
  else if (neg > pos) { sentiment = "NEGATIVE"; score = Math.max(0.05, 0.5 - neg * 0.1); }

  return res.json({ success: true, data: { sentiment, score, positiveSignals: pos, negativeSignals: neg } });
}));

// POST /api/ai/improve-reply
router.post("/improve-reply", asyncHandler(async (req: AuthRequest, res: Response) => {
  const { text, tone } = req.body;
  if (!text) return res.status(400).json({ success: false, error: "Text required" });

  const result = await AiService.generateReply({
    reviewText:   text,
    rating:       3,
    reviewerName: "Guest",
    tone:         tone || "professional",
    businessName: "our business",
    instructions: `Improve this existing reply draft: "${text}". Keep roughly the same length and meaning.`,
  });

  return res.json({ success: true, data: { improvedText: result.reply, tone, source: result.source } });
}));

// GET /api/ai/config  — returns current provider info (no secrets)
router.get("/config", asyncHandler(async (_req: AuthRequest, res: Response) => {
  const config = await AiService.getConfig();
  return res.json({
    success: true,
    data: {
      provider:   config.provider,
      model:      config.model,
      autoReply:  config.autoReply,
      hasApiKey:  !!config.apiKey,
    },
  });
}));

export default router;
