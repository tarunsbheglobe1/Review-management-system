import * as configRepo from "../repositories/agodaConfigRepository";

export class AgodaAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgodaAuthError";
  }
}

export interface ResolvedAgodaAuth {
  propertyId: string;
  hotelId: string;
}

// MOCK ADAPTER: real Agoda auth isn't implemented yet (no confirmed
// public Reviews API). This still enforces the same gating a real
// integration would (config must exist + be enabled), so the sync/reply
// flow and error paths are exercised for real — only the actual network
// call in agodaApiClient.ts is mocked. Real credential validation (API
// key/secret, OAuth, etc. — whatever Agoda ends up requiring) goes
// here once real docs are available, reading from Global Settings section
// "agoda" the same way expediaAuth.ts/bookingAuth.ts do.
export async function resolveAuth(businessId: string, hotelId: string): Promise<ResolvedAgodaAuth> {
  const config = await configRepo.findByHotel(businessId, hotelId);
  if (!config) {
    throw new AgodaAuthError("No Agoda configuration found for this property.");
  }
  if (!config.apiEnabled) {
    throw new AgodaAuthError("Agoda integration is disabled for this property.");
  }
  return { propertyId: config.propertyId, hotelId };
}
