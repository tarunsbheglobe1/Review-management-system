import { prisma } from "../lib/prisma";
import { scoreToStarBucket } from "../modules/bookingcom/utils/mapper";
import { ratingBucketToSentiment, Channel, Sentiment } from "./UnifiedReviewAnalytics";

// Merges pending (not-yet-used) AI reply drafts across every channel into one
// queue for the Automation page — same normalization philosophy as
// UnifiedReviewAnalytics.ts, but for AiReplyHistory instead of raw reviews.
// AiReplyHistory.reviewId is a polymorphic column (no DB relation possible
// across 3 different review tables), so the "join" happens here in JS.

export interface PendingAiReply {
  id: string;
  channel: Channel;
  reviewerName: string;
  rating: number; // 1-5
  text: string;
  sentiment: Sentiment;
  publishedAt: string;
  aiReply: {
    id: string;
    generatedReply: string;
    tone: string;
    model: string;
    createdAt: string;
    wasUsed: boolean;
  };
}

export async function listPendingAiReplies(businessId: string): Promise<PendingAiReply[]> {
  const historyRows = await prisma.aiReplyHistory.findMany({
    where: { businessId, wasUsed: false },
    orderBy: { createdAt: "desc" },
  });

  // Keep only the latest draft per (channel, reviewId) — mirrors the old
  // `aiReplies: { take: 1 }` behavior on the Google-only endpoint.
  const latestByKey = new Map<string, (typeof historyRows)[number]>();
  for (const h of historyRows) {
    const key = `${h.channel}:${h.reviewId}`;
    if (!latestByKey.has(key)) latestByKey.set(key, h);
  }
  const latest = [...latestByKey.values()];

  const idsFor = (channel: string) => latest.filter((h) => h.channel === channel).map((h) => h.reviewId);
  const googleIds = idsFor("google");
  const bookingIds = idsFor("booking");
  const expediaIds = idsFor("expedia");

  // The 6 mock-adapter OTA channels all share the exact same review shape
  // (guestName, rating already 1-5, reviewText, submittedAt, isReplied) —
  // one generic lookup covers all of them instead of 6 near-identical blocks.
  const SIMPLE_CHANNELS = ["agoda", "airbnb", "tripcom", "hostelworld", "hotelbeds", "traveloka"] as const;
  const simpleModels: Record<(typeof SIMPLE_CHANNELS)[number], any> = {
    agoda: prisma.agodaReview,
    airbnb: prisma.airbnbReview,
    tripcom: prisma.tripComReview,
    hostelworld: prisma.hostelworldReview,
    hotelbeds: prisma.hotelbedsReview,
    traveloka: prisma.travelokaReview,
  };

  const [googleReviews, bookingReviews, expediaReviews, ...simpleReviewLists] = await Promise.all([
    googleIds.length
      ? prisma.review.findMany({ where: { id: { in: googleIds }, businessId, reply: null } })
      : Promise.resolve([]),
    bookingIds.length
      ? prisma.bookingComReview.findMany({ where: { id: { in: bookingIds }, businessId, isReplied: false } })
      : Promise.resolve([]),
    expediaIds.length
      ? prisma.expediaReview.findMany({ where: { id: { in: expediaIds }, businessId, isReplied: false } })
      : Promise.resolve([]),
    ...SIMPLE_CHANNELS.map((channel) => {
      const ids = idsFor(channel);
      return ids.length
        ? simpleModels[channel].findMany({ where: { id: { in: ids }, businessId, isReplied: false } })
        : Promise.resolve([]);
    }),
  ]);

  const googleById = new Map(googleReviews.map((r) => [r.id, r]));
  const bookingById = new Map(bookingReviews.map((r) => [r.id, r]));
  const expediaById = new Map(expediaReviews.map((r) => [r.id, r]));
  const simpleByIdByChannel = new Map(
    SIMPLE_CHANNELS.map((channel, i) => [channel, new Map(simpleReviewLists[i].map((r: any) => [r.id, r]))]),
  );

  const result: PendingAiReply[] = [];

  for (const h of latest) {
    const aiReply = {
      id: h.id,
      generatedReply: h.generatedReply,
      tone: h.tone,
      model: h.model,
      createdAt: h.createdAt.toISOString(),
      wasUsed: h.wasUsed,
    };

    if (h.channel === "google") {
      const r = googleById.get(h.reviewId);
      if (!r) continue; // already replied, or review no longer exists
      result.push({
        id: r.id,
        channel: "google",
        reviewerName: r.reviewerName,
        rating: r.rating,
        text: r.text,
        sentiment: r.sentiment === "POSITIVE" || r.sentiment === "NEGATIVE" ? r.sentiment : "NEUTRAL",
        publishedAt: r.publishedAt.toISOString(),
        aiReply,
      });
    } else if (h.channel === "booking") {
      const r = bookingById.get(h.reviewId);
      if (!r) continue;
      result.push({
        id: r.id,
        channel: "booking",
        reviewerName: r.guestName,
        rating: scoreToStarBucket(r.overallScore),
        text: [r.positiveReview, r.negativeReview].filter(Boolean).join("\n\n"),
        sentiment: ratingBucketToSentiment(scoreToStarBucket(r.overallScore)),
        publishedAt: r.createdTimestamp.toISOString(),
        aiReply,
      });
    } else if (h.channel === "expedia") {
      const r = expediaById.get(h.reviewId);
      if (!r) continue;
      result.push({
        id: r.id,
        channel: "expedia",
        reviewerName: r.guestName,
        rating: r.rating,
        text: r.reviewText,
        sentiment: ratingBucketToSentiment(r.rating),
        publishedAt: r.submittedAt.toISOString(),
        aiReply,
      });
    } else if ((SIMPLE_CHANNELS as readonly string[]).includes(h.channel)) {
      const r: any = simpleByIdByChannel.get(h.channel as (typeof SIMPLE_CHANNELS)[number])?.get(h.reviewId);
      if (!r) continue;
      result.push({
        id: r.id,
        channel: h.channel as Channel,
        reviewerName: r.guestName,
        rating: r.rating,
        text: r.reviewText,
        sentiment: ratingBucketToSentiment(r.rating),
        publishedAt: r.submittedAt.toISOString(),
        aiReply,
      });
    }
  }

  return result.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}
