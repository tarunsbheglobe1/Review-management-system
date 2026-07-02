import { prisma } from "../../../lib/prisma";
import { Prisma } from "@prisma/client";
import { scoreToStarBucket } from "../utils/mapper";
import { extractTopKeywords } from "../utils/keywordAnalysis";
import * as scoreRepo from "../repositories/bookingPropertyScoreRepository";

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function startOfWeek(d: Date) {
  const x = startOfDay(d);
  x.setDate(x.getDate() - x.getDay());
  return x;
}
function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

// `restrictHotelIds`, when provided (non-OWNER users), scopes the dashboard
// to that set of hotels regardless of `hotelId`.
export async function getDashboard(businessId: string, hotelId?: string, restrictHotelIds?: string[]) {
  const where: Prisma.BookingComReviewWhereInput = {
    businessId,
    ...(hotelId ? { hotelId } : restrictHotelIds ? { hotelId: { in: restrictHotelIds } } : {}),
  };
  const now = new Date();

  const reviews = await prisma.bookingComReview.findMany({
    where,
    select: {
      overallScore: true,
      countryCode: true,
      languageCode: true,
      isReplied: true,
      createdTimestamp: true,
      positiveReview: true,
      negativeReview: true,
    },
  });

  const totalReviews = reviews.length;
  const averageScore = totalReviews ? round1(reviews.reduce((s, r) => s + r.overallScore, 0) / totalReviews) : 0;

  const starBuckets: Record<"1" | "2" | "3" | "4" | "5", number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  let positiveReviews = 0;
  let negativeReviews = 0;

  for (const r of reviews) {
    const bucket = scoreToStarBucket(r.overallScore);
    starBuckets[String(bucket) as "1" | "2" | "3" | "4" | "5"] += 1;
    if (bucket >= 4) positiveReviews += 1;
    else if (bucket <= 2) negativeReviews += 1;
  }

  const repliedReviews = reviews.filter((r) => r.isReplied).length;
  const unansweredReviews = totalReviews - repliedReviews;

  const todayStart = startOfDay(now);
  const weekStart = startOfWeek(now);
  const monthStart = startOfMonth(now);

  const todayReviews = reviews.filter((r) => r.createdTimestamp >= todayStart).length;
  const weekReviews = reviews.filter((r) => r.createdTimestamp >= weekStart).length;
  const monthReviews = reviews.filter((r) => r.createdTimestamp >= monthStart).length;

  const countryDistribution = countBy(reviews.map((r) => r.countryCode));
  const languageDistribution = countBy(reviews.map((r) => r.languageCode));

  const topComplaints = extractTopKeywords(reviews.map((r) => r.negativeReview));
  const topPositiveKeywords = extractTopKeywords(reviews.map((r) => r.positiveReview));

  const [recentReviews, reviewTrend, avgScoreTrend, lastMonthReviews, propertyScores] = await Promise.all([
    prisma.bookingComReview.findMany({ where, orderBy: { createdTimestamp: "desc" }, take: 10 }),
    getDailyTrend(where, 30),
    getDailyAvgScoreTrend(where, 30),
    prisma.bookingComReview.findMany({
      where: { ...where, createdTimestamp: { gte: startOfMonth(new Date(now.getFullYear(), now.getMonth() - 1, 1)), lt: monthStart } },
      select: { overallScore: true },
    }),
    hotelId
      ? scoreRepo.findByHotel(businessId, hotelId).then((s) => (s ? [s] : []))
      : restrictHotelIds
        ? scoreRepo.listByHotelIds(businessId, restrictHotelIds)
        : scoreRepo.listByBusiness(businessId),
  ]);

  const lastMonthAvg = lastMonthReviews.length
    ? round1(lastMonthReviews.reduce((s, r) => s + r.overallScore, 0) / lastMonthReviews.length)
    : 0;

  // Overall rating prefers Booking.com's own cached property score (authoritative,
  // includes reviews outside our local pagination window) — falls back to the
  // locally-computed average when no property score has been synced yet.
  const overallScore = propertyScores.length
    ? round1(propertyScores.reduce((s, p) => s + p.overallScore, 0) / propertyScores.length)
    : averageScore;
  const categoryScores = propertyScores.length
    ? {
        clean: avgOf(propertyScores.map((p) => p.cleanScore)),
        facilities: avgOf(propertyScores.map((p) => p.facilitiesScore)),
        comfort: avgOf(propertyScores.map((p) => p.comfortScore)),
        location: avgOf(propertyScores.map((p) => p.locationScore)),
        services: avgOf(propertyScores.map((p) => p.servicesScore)),
        staff: avgOf(propertyScores.map((p) => p.staffScore)),
        value: avgOf(propertyScores.map((p) => p.valueScore)),
      }
    : null;

  return {
    overallScore,
    totalReviews,
    averageRating: averageScore,
    categoryScores,
    starBuckets,
    positiveReviews,
    negativeReviews,
    positiveReviewPercentage: totalReviews ? round1((positiveReviews / totalReviews) * 100) : 0,
    negativeReviewPercentage: totalReviews ? round1((negativeReviews / totalReviews) * 100) : 0,
    unansweredReviews,
    repliedReviews,
    replyRatePercent: totalReviews ? round1((repliedReviews / totalReviews) * 100) : 0,
    todayReviews,
    weekReviews,
    monthReviews,
    recentReviews,
    reviewTrend,
    averageScoreTrend: avgScoreTrend,
    countryDistribution,
    languageDistribution,
    topComplaints,
    topPositiveKeywords,
    monthlyComparison: { thisMonth: monthReviews, thisMonthAvgScore: averageScore, lastMonthAvgScore: lastMonthAvg },
  };
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function avgOf(values: (number | null)[]): number | null {
  const present = values.filter((v): v is number => v != null);
  if (present.length === 0) return null;
  return round1(present.reduce((s, v) => s + v, 0) / present.length);
}

function countBy(values: (string | null)[]): { label: string; count: number }[] {
  const map = new Map<string, number>();
  for (const v of values) {
    if (!v) continue;
    map.set(v, (map.get(v) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([label, count]) => ({ label, count }));
}

async function getDailyTrend(where: Prisma.BookingComReviewWhereInput, days: number) {
  const since = new Date();
  since.setDate(since.getDate() - days);

  const rows = await prisma.bookingComReview.findMany({
    where: { ...where, createdTimestamp: { gte: since } },
    select: { createdTimestamp: true },
  });

  const byDay = new Map<string, number>();
  for (const r of rows) {
    const key = r.createdTimestamp.toISOString().slice(0, 10);
    byDay.set(key, (byDay.get(key) ?? 0) + 1);
  }

  return Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }));
}

async function getDailyAvgScoreTrend(where: Prisma.BookingComReviewWhereInput, days: number) {
  const since = new Date();
  since.setDate(since.getDate() - days);

  const rows = await prisma.bookingComReview.findMany({
    where: { ...where, createdTimestamp: { gte: since } },
    select: { createdTimestamp: true, overallScore: true },
  });

  const byDay = new Map<string, { sum: number; count: number }>();
  for (const r of rows) {
    const key = r.createdTimestamp.toISOString().slice(0, 10);
    const entry = byDay.get(key) ?? { sum: 0, count: 0 };
    entry.sum += r.overallScore;
    entry.count += 1;
    byDay.set(key, entry);
  }

  return Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, { sum, count }]) => ({ date, averageScore: round1(sum / count) }));
}
