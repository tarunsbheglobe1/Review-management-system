import { describe, it, expect, vi } from "vitest";
import { requireRole, AuthRequest } from "../../../middleware/auth";
import { VIEW_ROLES, REPLY_ROLES, WRITE_ROLES } from "../../../routes/booking";

function mockReqRes(role: string | undefined) {
  const req = { user: role ? { id: "u1", email: "u@x.com", name: "U", role } : undefined } as AuthRequest;
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const res = { status } as unknown as import("express").Response;
  const next = vi.fn();
  return { req, res, next, status, json };
}

describe("Booking.com permission matrix", () => {
  it("RECEPTION can view but cannot reply or write config", () => {
    const view = mockReqRes("RECEPTION");
    requireRole(...VIEW_ROLES)(view.req, view.res, view.next);
    expect(view.next).toHaveBeenCalled();

    const reply = mockReqRes("RECEPTION");
    requireRole(...REPLY_ROLES)(reply.req, reply.res, reply.next);
    expect(reply.next).not.toHaveBeenCalled();
    expect(reply.status).toHaveBeenCalledWith(403);

    const write = mockReqRes("RECEPTION");
    requireRole(...WRITE_ROLES)(write.req, write.res, write.next);
    expect(write.next).not.toHaveBeenCalled();
  });

  it("MANAGER can view and reply but cannot write hotel config/credentials", () => {
    const reply = mockReqRes("MANAGER");
    requireRole(...REPLY_ROLES)(reply.req, reply.res, reply.next);
    expect(reply.next).toHaveBeenCalled();

    const write = mockReqRes("MANAGER");
    requireRole(...WRITE_ROLES)(write.req, write.res, write.next);
    expect(write.next).not.toHaveBeenCalled();
    expect(write.status).toHaveBeenCalledWith(403);
  });

  it("OWNER can view, reply, and write config", () => {
    for (const roles of [VIEW_ROLES, REPLY_ROLES, WRITE_ROLES]) {
      const { req, res, next } = mockReqRes("OWNER");
      requireRole(...roles)(req, res, next);
      expect(next).toHaveBeenCalled();
    }
  });

  it("rejects requests with no authenticated user (401)", () => {
    const { req, res, next, status } = mockReqRes(undefined);
    requireRole(...VIEW_ROLES)(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(401);
  });

  it("rejects an unrecognized role", () => {
    const { req, res, next, status } = mockReqRes("RANDOM_ROLE");
    requireRole(...VIEW_ROLES)(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(403);
  });
});
