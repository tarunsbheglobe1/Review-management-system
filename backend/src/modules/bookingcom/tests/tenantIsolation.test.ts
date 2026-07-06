import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    bookingComReview: {
      findMany: vi.fn(),
      count: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    bookingComHotelConfig: {
      findFirst: vi.fn(),
    },
    userPropertyAccess: {
      findMany: vi.fn(),
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    $transaction: vi.fn((ops: unknown[]) => Promise.all(ops as Promise<unknown>[])),
  },
}));

vi.mock("../../../lib/prisma", () => ({ prisma: mockPrisma }));

import { buildWhere, list, findById, upsertReview } from "../repositories/bookingReviewRepository";
import * as configRepo from "../repositories/bookingConfigRepository";
import * as accessRepo from "../repositories/userPropertyAccessRepository";
import { BookingComRawReview } from "../entities/booking.entities";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("bookingReviewRepository — tenant isolation", () => {
  it("buildWhere always scopes by businessId, even with no filters", () => {
    const where = buildWhere("biz_1", {});
    expect(where.businessId).toBe("biz_1");
  });

  it("buildWhere never lets a filter override businessId", () => {
    // hotelId/search filters must be *additional* constraints, not replace tenant scoping
    const where = buildWhere("biz_1", { hotelId: "hotel_9", search: "great" });
    expect(where.businessId).toBe("biz_1");
    expect(where.hotelId).toBe("hotel_9");
  });

  it("buildWhere restricts to the given hotelIds for non-OWNER users with no explicit hotelId filter", () => {
    const where = buildWhere("biz_1", {}, ["hotel_a", "hotel_b"]);
    expect(where.hotelId).toEqual({ in: ["hotel_a", "hotel_b"] });
  });

  it("buildWhere lets an explicit (pre-validated) hotelId filter win over restrictHotelIds", () => {
    const where = buildWhere("biz_1", { hotelId: "hotel_a" }, ["hotel_a", "hotel_b"]);
    expect(where.hotelId).toBe("hotel_a");
  });

  it("buildWhere with an empty restrictHotelIds array yields zero-match filter (no assigned properties)", () => {
    const where = buildWhere("biz_1", {}, []);
    expect(where.hotelId).toEqual({ in: [] });
  });

  it("list() passes businessId through to the underlying Prisma query", async () => {
    mockPrisma.bookingComReview.findMany.mockResolvedValue([]);
    mockPrisma.bookingComReview.count.mockResolvedValue(0);

    await list("biz_42", {});

    const callArgs = mockPrisma.bookingComReview.findMany.mock.calls[0][0];
    expect(callArgs.where.businessId).toBe("biz_42");
  });

  it("findById() scopes the lookup by businessId — a review from another tenant returns null", async () => {
    mockPrisma.bookingComReview.findFirst.mockResolvedValue(null);

    const result = await findById("biz_1", "review_owned_by_other_tenant");

    expect(result).toBeNull();
    const callArgs = mockPrisma.bookingComReview.findFirst.mock.calls[0][0];
    expect(callArgs.where).toEqual({ id: "review_owned_by_other_tenant", businessId: "biz_1" });
  });

  it("upsertReview() throws instead of touching a review owned by a different business", async () => {
    mockPrisma.bookingComReview.findUnique.mockResolvedValue({
      id: "rv_1",
      businessId: "biz_OTHER_TENANT",
      guestName: "Someone",
      overallScore: 8,
      positiveReview: null,
      negativeReview: null,
      lastChangedTimestamp: new Date(),
      isReplied: false,
      replyText: null,
    });

    const raw: BookingComRawReview = {
      review_id: "rv_1",
      created_timestamp: new Date().toISOString().replace("T", " ").slice(0, 19),
      last_change_timestamp: new Date().toISOString().replace("T", " ").slice(0, 19),
      content: { language_code: "en", positive: null, negative: null },
      scoring: { review_score: 9 },
      reviewer: { name: "Attacker Controlled Name", is_genius: false },
    };

    await expect(upsertReview("biz_1", "hotel_1", "bk_hotel_1", raw)).rejects.toThrow(/Tenant mismatch/);
    expect(mockPrisma.bookingComReview.update).not.toHaveBeenCalled();
  });
});

describe("bookingConfigRepository — tenant isolation", () => {
  it("findByHotel scopes by businessId", async () => {
    mockPrisma.bookingComHotelConfig.findFirst.mockResolvedValue(null);
    await configRepo.findByHotel("biz_1", "hotel_1");
    const callArgs = mockPrisma.bookingComHotelConfig.findFirst.mock.calls[0][0];
    expect(callArgs.where).toEqual({ businessId: "biz_1", hotelId: "hotel_1", deletedAt: null });
  });
});

describe("userPropertyAccessRepository — tenant isolation", () => {
  it("getAssignedHotelIds scopes by both userId and businessId", async () => {
    mockPrisma.userPropertyAccess.findMany.mockResolvedValue([{ hotelId: "hotel_1" }, { hotelId: "hotel_2" }]);
    const ids = await accessRepo.getAssignedHotelIds("user_1", "biz_1");
    expect(ids).toEqual(["hotel_1", "hotel_2"]);
    const callArgs = mockPrisma.userPropertyAccess.findMany.mock.calls[0][0];
    expect(callArgs.where).toEqual({ userId: "user_1", businessId: "biz_1" });
  });

  it("setAssignedHotels replaces the full set (delete then create), deduping input", async () => {
    const result = await accessRepo.setAssignedHotels("user_1", "biz_1", ["hotel_a", "hotel_a", "hotel_b"]);
    expect(result).toEqual(["hotel_a", "hotel_b"]);
    expect(mockPrisma.userPropertyAccess.deleteMany).toHaveBeenCalledWith({ where: { userId: "user_1", businessId: "biz_1" } });
    expect(mockPrisma.userPropertyAccess.createMany).toHaveBeenCalledWith({
      data: [
        { userId: "user_1", businessId: "biz_1", hotelId: "hotel_a" },
        { userId: "user_1", businessId: "biz_1", hotelId: "hotel_b" },
      ],
    });
  });

  it("setAssignedHotels with an empty list only deletes (revokes all access)", async () => {
    const result = await accessRepo.setAssignedHotels("user_1", "biz_1", []);
    expect(result).toEqual([]);
    expect(mockPrisma.userPropertyAccess.deleteMany).toHaveBeenCalled();
    expect(mockPrisma.userPropertyAccess.createMany).not.toHaveBeenCalled();
  });
});
