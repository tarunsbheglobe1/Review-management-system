import { describe, it, expect, vi, beforeEach } from "vitest";

const { state, mockPrisma, mockQueueAdd } = vi.hoisted(() => ({
  state: { scheduledCallback: null as (() => Promise<void>) | null },
  mockPrisma: { bookingComHotelConfig: { findMany: vi.fn() } },
  mockQueueAdd: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("node-cron", () => ({
  default: {
    schedule: (_expr: string, cb: () => Promise<void>) => {
      state.scheduledCallback = cb;
      return { stop: vi.fn() };
    },
  },
}));

vi.mock("../../../lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("../../../lib/queue", () => ({ bookingSyncQueue: { add: mockQueueAdd } }));

import { startBookingSyncScheduler } from "../scheduler/bookingSyncScheduler";

beforeEach(() => {
  vi.clearAllMocks();
  state.scheduledCallback = null;
});

describe("bookingSyncScheduler", () => {
  it("registers a cron job on start", () => {
    startBookingSyncScheduler();
    expect(state.scheduledCallback).not.toBeNull();
  });

  it("enqueues a sync job per hotel that has auto-sync fully enabled", async () => {
    mockPrisma.bookingComHotelConfig.findMany.mockResolvedValue([
      { businessId: "biz_1", hotelId: "hotel_1" },
      { businessId: "biz_2", hotelId: "hotel_2" },
    ]);

    startBookingSyncScheduler();
    await state.scheduledCallback!();

    // Only rows matching apiEnabled && autoSyncEnabled && reviewSyncEnabled are fetched —
    // that filter lives in the Prisma `where`, verify it was requested correctly.
    const queryArgs = mockPrisma.bookingComHotelConfig.findMany.mock.calls[0][0];
    expect(queryArgs.where).toEqual({ apiEnabled: true, autoSyncEnabled: true, reviewSyncEnabled: true, deletedAt: null });

    expect(mockQueueAdd).toHaveBeenCalledTimes(2);
    expect(mockQueueAdd).toHaveBeenCalledWith(
      "sync-hotel",
      expect.objectContaining({ businessId: "biz_1", hotelId: "hotel_1", triggeredBy: "cron" }),
      expect.objectContaining({ attempts: 3 }),
    );
  });

  it("enqueues nothing when no hotel has auto-sync enabled", async () => {
    mockPrisma.bookingComHotelConfig.findMany.mockResolvedValue([]);

    startBookingSyncScheduler();
    await state.scheduledCallback!();

    expect(mockQueueAdd).not.toHaveBeenCalled();
  });

  it("skips a hotel whose syncIntervalMinutes hasn't elapsed yet", async () => {
    mockPrisma.bookingComHotelConfig.findMany.mockResolvedValue([
      { businessId: "biz_1", hotelId: "hotel_1", lastSyncAt: new Date(), syncIntervalMinutes: 60 },
      { businessId: "biz_2", hotelId: "hotel_2", lastSyncAt: new Date(Date.now() - 61 * 60_000), syncIntervalMinutes: 60 },
    ]);

    startBookingSyncScheduler();
    await state.scheduledCallback!();

    expect(mockQueueAdd).toHaveBeenCalledTimes(1);
    expect(mockQueueAdd).toHaveBeenCalledWith(
      "sync-hotel",
      expect.objectContaining({ businessId: "biz_2", hotelId: "hotel_2" }),
      expect.anything(),
    );
  });

  it("continues enqueueing remaining hotels if one enqueue fails", async () => {
    mockPrisma.bookingComHotelConfig.findMany.mockResolvedValue([
      { businessId: "biz_1", hotelId: "hotel_1" },
      { businessId: "biz_2", hotelId: "hotel_2" },
    ]);
    mockQueueAdd.mockRejectedValueOnce(new Error("queue unavailable")).mockResolvedValueOnce(undefined);

    startBookingSyncScheduler();
    await expect(state.scheduledCallback!()).resolves.not.toThrow();

    expect(mockQueueAdd).toHaveBeenCalledTimes(2);
  });
});
