import * as configRepo from "../repositories/tripcomConfigRepository";

export class TripComAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TripComAuthError";
  }
}

export interface ResolvedTripComAuth {
  propertyId: string;
  hotelId: string;
}

// MOCK ADAPTER: real Trip.com auth isn't implemented yet (no confirmed
// public Reviews API). This still enforces the same gating a real
// integration would (config must exist + be enabled), so the sync/reply
// flow and error paths are exercised for real — only the actual network
// call in tripcomApiClient.ts is mocked. Real credential validation (API
// key/secret, OAuth, etc. — whatever Trip.com ends up requiring) goes
// here once real docs are available, reading from Global Settings section
// "tripcom" the same way expediaAuth.ts/bookingAuth.ts do.
export async function resolveAuth(businessId: string, hotelId: string): Promise<ResolvedTripComAuth> {
  const config = await configRepo.findByHotel(businessId, hotelId);
  if (!config) {
    throw new TripComAuthError("No Trip.com configuration found for this property.");
  }
  if (!config.apiEnabled) {
    throw new TripComAuthError("Trip.com integration is disabled for this property.");
  }
  return { propertyId: config.propertyId, hotelId };
}
