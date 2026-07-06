import * as configRepo from "../repositories/airbnbConfigRepository";

export class AirbnbAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AirbnbAuthError";
  }
}

export interface ResolvedAirbnbAuth {
  propertyId: string;
  hotelId: string;
}

// MOCK ADAPTER: real Airbnb auth isn't implemented yet (no confirmed
// public Reviews API). This still enforces the same gating a real
// integration would (config must exist + be enabled), so the sync/reply
// flow and error paths are exercised for real — only the actual network
// call in airbnbApiClient.ts is mocked. Real credential validation (API
// key/secret, OAuth, etc. — whatever Airbnb ends up requiring) goes
// here once real docs are available, reading from Global Settings section
// "airbnb" the same way expediaAuth.ts/bookingAuth.ts do.
export async function resolveAuth(businessId: string, hotelId: string): Promise<ResolvedAirbnbAuth> {
  const config = await configRepo.findByHotel(businessId, hotelId);
  if (!config) {
    throw new AirbnbAuthError("No Airbnb configuration found for this property.");
  }
  if (!config.apiEnabled) {
    throw new AirbnbAuthError("Airbnb integration is disabled for this property.");
  }
  return { propertyId: config.propertyId, hotelId };
}
