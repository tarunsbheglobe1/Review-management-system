import * as configRepo from "../repositories/travelokaConfigRepository";

export class TravelokaAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TravelokaAuthError";
  }
}

export interface ResolvedTravelokaAuth {
  propertyId: string;
  hotelId: string;
}

// MOCK ADAPTER: real Traveloka auth isn't implemented yet (no confirmed
// public Reviews API). This still enforces the same gating a real
// integration would (config must exist + be enabled), so the sync/reply
// flow and error paths are exercised for real — only the actual network
// call in travelokaApiClient.ts is mocked. Real credential validation (API
// key/secret, OAuth, etc. — whatever Traveloka ends up requiring) goes
// here once real docs are available, reading from Global Settings section
// "traveloka" the same way expediaAuth.ts/bookingAuth.ts do.
export async function resolveAuth(businessId: string, hotelId: string): Promise<ResolvedTravelokaAuth> {
  const config = await configRepo.findByHotel(businessId, hotelId);
  if (!config) {
    throw new TravelokaAuthError("No Traveloka configuration found for this property.");
  }
  if (!config.apiEnabled) {
    throw new TravelokaAuthError("Traveloka integration is disabled for this property.");
  }
  return { propertyId: config.propertyId, hotelId };
}
