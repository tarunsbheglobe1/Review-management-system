import { prisma } from "../lib/prisma";
import { logger } from "../utils/logger";

interface AuditOptions {
  userId?:      string;
  businessId?:  string;
  superAdminId?: string;
  action:       string;
  entityType:   string;
  entityId?:    string;
  oldValues?:   unknown;
  newValues?:   unknown;
  description?: string;
  ipAddress?:   string;
  userAgent?:   string;
}

export class AuditService {
  static async log(opts: AuditOptions): Promise<void> {
    try {
      if (opts.superAdminId) {
        await prisma.superAdminAuditLog.create({
          data: {
            superAdminId: opts.superAdminId,
            action:       opts.action,
            entityType:   opts.entityType,
            entityId:     opts.entityId,
            description:  opts.description,
            oldValues:    opts.oldValues ? JSON.stringify(opts.oldValues) : null,
            newValues:    opts.newValues ? JSON.stringify(opts.newValues) : null,
            ipAddress:    opts.ipAddress,
            userAgent:    opts.userAgent,
          },
        });
      } else {
        await prisma.auditLog.create({
          data: {
            userId:     opts.userId,
            businessId: opts.businessId,
            action:     opts.action,
            entityType: opts.entityType,
            entityId:   opts.entityId,
            oldValues:  opts.oldValues ? JSON.stringify(opts.oldValues) : null,
            newValues:  opts.newValues ? JSON.stringify(opts.newValues) : null,
            ipAddress:  opts.ipAddress,
            userAgent:  opts.userAgent,
          },
        });
      }
    } catch (err) {
      logger.warn("AuditService.log failed (non-critical):", String(err));
    }
  }

  static fromRequest(req: { ip?: string; headers?: Record<string, unknown> }) {
    return {
      ipAddress: req.ip || "unknown",
      userAgent: String(req.headers?.["user-agent"] || ""),
    };
  }
}
