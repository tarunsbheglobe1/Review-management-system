import { decryptCredentials } from "../utils/encryption";
import * as configRepo from "../repositories/bookingConfigRepository";

export class BookingAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BookingAuthError";
  }
}

export interface ResolvedBookingAuth {
  baseUrl: string;
  authHeader: string;
  bookingHotelId: string;
}

// Resolves the effective base URL + Basic-Auth header for a hotel's
// Booking.com connection, decrypting stored credentials on demand.
// Credentials never leave this function decrypted.
export async function resolveAuth(businessId: string, hotelId: string): Promise<ResolvedBookingAuth> {
  const config = await configRepo.findByHotel(businessId, hotelId);
  if (!config) {
    throw new BookingAuthError("No Booking.com configuration found for this hotel.");
  }
  if (!config.apiEnabled) {
    throw new BookingAuthError("Booking.com integration is disabled for this hotel.");
  }
  if (!config.credentialsEncrypted) {
    throw new BookingAuthError("Booking.com machine account credentials are not configured for this hotel.");
  }

  const { username, password } = decryptCredentials(config.credentialsEncrypted);
  if (!username || !password) {
    throw new BookingAuthError("Stored Booking.com credentials are incomplete.");
  }

  // Booking.com's Guest Review API has a single base URL for all accounts;
  // apiBaseUrl is only an override hook (e.g. for testing against a mock server).
  const baseUrl = config.apiBaseUrl || process.env.BOOKING_API_BASE_URL || "https://supply-xml.booking.com";

  const authHeader = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;

  return { baseUrl, authHeader, bookingHotelId: config.bookingHotelId };
}
