import { Response } from "express";
import { AuthRequest } from "../../../middleware/auth";
import { AuditService } from "../../../services/AuditService";
import { logger } from "../../../utils/logger";
import * as configRepo from "../repositories/bookingConfigRepository";
import { hotelConfigSchema } from "../validators/booking.validators";
import { maskUsername } from "../utils/encryption";
import { resolveAuth, BookingAuthError } from "../auth/bookingAuth";
import { testConnection as apiTestConnection } from "../services/bookingApiClient";
import { HotelConfigDto } from "../dto/booking.dto";
import { param } from "../utils/requestHelpers";

function toDto(config: NonNullable<Awaited<ReturnType<typeof configRepo.findByHotel>>>): HotelConfigDto {
  return {
    id: config.id,
    hotelId: config.hotelId,
    bookingHotelId: config.bookingHotelId,
    usernameMasked: maskUsername(config.username),
    hasCredentials: !!config.credentialsEncrypted,
    environment: config.environment,
    apiBaseUrl: config.apiBaseUrl,
    apiEnabled: config.apiEnabled,
    autoSyncEnabled: config.autoSyncEnabled,
    reviewSyncEnabled: config.reviewSyncEnabled,
    replyEnabled: config.replyEnabled,
    lastSyncAt: config.lastSyncAt,
    lastSuccessfulSyncAt: config.lastSuccessfulSyncAt,
    lastError: config.lastError,
    healthStatus: config.healthStatus,
  };
}

export async function getConfig(req: AuthRequest, res: Response) {
  const config = await configRepo.findByHotel(req.businessId!, param(req.params.hotelId));
  if (!config) {
    return res.json({ success: true, data: null });
  }
  return res.json({ success: true, data: toDto(config) });
}

export async function saveConfig(req: AuthRequest, res: Response) {
  const parsed = hotelConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
  }

  const businessId = req.businessId!;
  const hotelId = param(req.params.hotelId);
  const before = await configRepo.findByHotel(businessId, hotelId);

  const config = await configRepo.upsertConfig(businessId, hotelId, parsed.data);

  await AuditService.log({
    userId: req.user?.id,
    businessId,
    action: before ? "UPDATE_BOOKING_CREDENTIALS" : "ENABLE_BOOKING_INTEGRATION",
    entityType: "BookingComHotelConfig",
    entityId: config.id,
    newValues: { bookingHotelId: parsed.data.bookingHotelId, environment: parsed.data.environment },
    ...AuditService.fromRequest(req),
  });

  logger.info("Booking.com hotel config saved", { businessId, hotelId, userId: req.user?.id });

  return res.status(before ? 200 : 201).json({ success: true, data: toDto(config), message: "Configuration saved" });
}

export async function testConnectionHandler(req: AuthRequest, res: Response) {
  const businessId = req.businessId!;
  const hotelId = param(req.params.hotelId);

  try {
    const auth = await resolveAuth(businessId, hotelId);
    const result = await apiTestConnection(auth);

    await AuditService.log({
      userId: req.user?.id,
      businessId,
      action: "TEST_BOOKING_CONNECTION",
      entityType: "BookingComHotelConfig",
      newValues: { ok: result.ok, message: result.message },
      ...AuditService.fromRequest(req),
    });

    return res.json({ success: result.ok, message: result.message });
  } catch (err) {
    const message = err instanceof BookingAuthError ? err.message : err instanceof Error ? err.message : String(err);
    return res.status(400).json({ success: false, error: message });
  }
}

export async function enableDisable(req: AuthRequest, res: Response, enabled: boolean) {
  const config = await configRepo.setEnabledByHotel(req.businessId!, param(req.params.hotelId), enabled);
  if (!config) return res.status(404).json({ success: false, error: "Configuration not found" });

  await AuditService.log({
    userId: req.user?.id,
    businessId: req.businessId,
    action: enabled ? "ENABLE_BOOKING_INTEGRATION" : "DISABLE_BOOKING_INTEGRATION",
    entityType: "BookingComHotelConfig",
    entityId: config.id,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, data: toDto(config) });
}

export { toDto as toConfigDto };
