import * as configRepo from "../repositories/hotelbedsConfigRepository";

export class HotelbedsAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HotelbedsAuthError";
  }
}

export interface ResolvedHotelbedsAuth {
  propertyId: string;
  hotelId: string;
}

// MOCK ADAPTER: real Hotelbeds auth isn't implemented yet (no confirmed
// public Reviews API). This still enforces the same gating a real
// integration would (config must exist + be enabled), so the sync/reply
// flow and error paths are exercised for real — only the actual network
// call in hotelbedsApiClient.ts is mocked. Real credential validation (API
// key/secret, OAuth, etc. — whatever Hotelbeds ends up requiring) goes
// here once real docs are available, reading from Global Settings section
// "hotelbeds" the same way expediaAuth.ts/bookingAuth.ts do.
export async function resolveAuth(businessId: string, hotelId: string): Promise<ResolvedHotelbedsAuth> {
  const config = await configRepo.findByHotel(businessId, hotelId);
  if (!config) {
    throw new HotelbedsAuthError("No Hotelbeds configuration found for this property.");
  }
  if (!config.apiEnabled) {
    throw new HotelbedsAuthError("Hotelbeds integration is disabled for this property.");
  }
  return { propertyId: config.propertyId, hotelId };
}
