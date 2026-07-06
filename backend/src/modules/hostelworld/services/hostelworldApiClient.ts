import { logger } from "../../../utils/logger";
import { ResolvedHostelworldAuth } from "../auth/hostelworldAuth";
import { HostelworldRawReview } from "../entities/hostelworld.entities";

// ── MOCK ADAPTER ─────────────────────────────────────────────────────────
// Hostelworld does not have a publicly-confirmed partner Reviews API.
// Every function below simulates a realistic response shape so the rest of
// the module (mapper, repository, service, scheduler, controllers, AI reply
// hookup) can be built and tested end-to-end today. Replace the body of
// each function with a real HTTP/GraphQL call once real docs/credentials
// arrive — the function signatures and return shapes ARE the real
// integration contract other modules call against, not placeholders.

export class HostelworldApiError extends Error {
  code: "AUTH_FAILED" | "NETWORK" | "UNKNOWN";
  constructor(message: string, code: HostelworldApiError["code"]) {
    super(message);
    this.name = "HostelworldApiError";
    this.code = code;
  }
}

const MOCK_GUEST_NAMES = ["Alex Morgan", "Priya Sharma", "Liam O'Connor", "Sofia Rossi", "Kenji Tanaka", "Maria Garcia"];
const MOCK_POSITIVE = [
  "Wonderful stay, the staff were incredibly helpful.",
  "Clean rooms and a great location, would come back.",
  "Exceeded expectations for the price.",
];
const MOCK_NEGATIVE = [
  "Room was smaller than expected and a bit noisy.",
  "Check-in took too long, otherwise fine.",
  "Breakfast options were limited.",
];

function seededRandom(seed: number): number {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

function numericSeed(propertyId: string): number {
  const digits = propertyId.replace(/\D/g, "");
  return Number(digits.slice(-6) || "1");
}

// Deterministic per-property mock data so repeated syncs of the same
// property return a stable set of reviews (mirrors what a real, paginated
// API would return for a given property until new reviews genuinely arrive).
export async function fetchAllGuestReviews(auth: ResolvedHostelworldAuth): Promise<HostelworldRawReview[]> {
  const base = numericSeed(auth.propertyId);
  const count = 3 + Math.floor(seededRandom(base) * 4); // 3-6 mock reviews
  const reviews: HostelworldRawReview[] = [];

  for (let i = 0; i < count; i++) {
    const r = seededRandom(base + i * 7);
    const positive = r > 0.35;
    reviews.push({
      id: `mock-${auth.propertyId}-${i}`,
      guestName: MOCK_GUEST_NAMES[i % MOCK_GUEST_NAMES.length],
      title: positive ? "Great stay" : "Mixed experience",
      reviewText: positive ? MOCK_POSITIVE[i % MOCK_POSITIVE.length] : MOCK_NEGATIVE[i % MOCK_NEGATIVE.length],
      rating: positive ? Math.min(5, 4 + Math.round(r)) : Math.max(1, 2 + Math.round(r)),
      stayDate: new Date(Date.now() - (i + 1) * 20 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      isEligibleForResponse: true,
      submittedAt: new Date(Date.now() - (i + 1) * 15 * 24 * 60 * 60 * 1000).toISOString(),
      replyText: null,
      replyTimestamp: null,
    });
  }

  logger.info(`[hostelworld] MOCK fetchAllGuestReviews returning ${reviews.length} simulated review(s) for property ${auth.propertyId}`);
  return reviews;
}

export async function submitReply(auth: ResolvedHostelworldAuth, reviewId: string, _replyText: string): Promise<{ status: string }> {
  logger.info(`[hostelworld] MOCK submitReply — simulating acceptance for review ${reviewId} on property ${auth.propertyId}`);
  return { status: "accepted" };
}

export async function testConnection(auth: ResolvedHostelworldAuth): Promise<{ ok: boolean; message: string }> {
  return { ok: true, message: `MOCK connection successful for property ${auth.propertyId} — no real Hostelworld API is wired up yet.` };
}
