import { describe, it, expect, vi, beforeEach } from "vitest";

const { getAssignedHotelIds } = vi.hoisted(() => ({ getAssignedHotelIds: vi.fn() }));
vi.mock("../repositories/userPropertyAccessRepository", () => ({ getAssignedHotelIds }));

import { resolveHotelScope, assertHotelAccessible, HotelAccessError } from "../services/bookingAccessControl";
import { AuthRequest } from "../../../middleware/auth";

function mockReq(role: string, businessId = "biz_1", userId = "user_1"): AuthRequest {
  return { user: { id: userId, email: "u@x.com", name: "U", role, businessId }, businessId } as AuthRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("resolveHotelScope", () => {
  it("returns unrestricted for OWNER without querying assignments", async () => {
    const scope = await resolveHotelScope(mockReq("OWNER"));
    expect(scope.unrestricted).toBe(true);
    expect(getAssignedHotelIds).not.toHaveBeenCalled();
  });

  it("returns the assigned hotel list for non-OWNER roles", async () => {
    getAssignedHotelIds.mockResolvedValue(["hotel_1", "hotel_2"]);
    const scope = await resolveHotelScope(mockReq("ADMIN"));
    expect(scope.unrestricted).toBe(false);
    expect(scope.hotelIds).toEqual(["hotel_1", "hotel_2"]);
    expect(getAssignedHotelIds).toHaveBeenCalledWith("user_1", "biz_1");
  });

  it("returns an empty scope (no access) for a non-OWNER with no assignments", async () => {
    getAssignedHotelIds.mockResolvedValue([]);
    const scope = await resolveHotelScope(mockReq("RECEPTION"));
    expect(scope.unrestricted).toBe(false);
    expect(scope.hotelIds).toEqual([]);
  });
});

describe("assertHotelAccessible", () => {
  it("never throws for OWNER, regardless of hotel", async () => {
    await expect(assertHotelAccessible(mockReq("OWNER"), "any_hotel")).resolves.toBeUndefined();
    expect(getAssignedHotelIds).not.toHaveBeenCalled();
  });

  it("passes for a non-OWNER when the hotel is in their assigned set", async () => {
    getAssignedHotelIds.mockResolvedValue(["hotel_1"]);
    await expect(assertHotelAccessible(mockReq("MANAGER"), "hotel_1")).resolves.toBeUndefined();
  });

  it("throws HotelAccessError for a non-OWNER when the hotel is not assigned", async () => {
    getAssignedHotelIds.mockResolvedValue(["hotel_1"]);
    await expect(assertHotelAccessible(mockReq("MANAGER"), "hotel_2")).rejects.toThrow(HotelAccessError);
  });

  it("throws HotelAccessError for a non-OWNER with zero assignments", async () => {
    getAssignedHotelIds.mockResolvedValue([]);
    await expect(assertHotelAccessible(mockReq("ADMIN"), "hotel_1")).rejects.toThrow(HotelAccessError);
  });
});
