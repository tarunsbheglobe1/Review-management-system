import * as configRepo from "../repositories/hostelworldConfigRepository";

export class HostelworldAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HostelworldAuthError";
  }
}

export interface ResolvedHostelworldAuth {
  propertyId: string;
  hotelId: string;
}

// MOCK ADAPTER: real Hostelworld auth isn't implemented yet (no confirmed
// public Reviews API). This still enforces the same gating a real
// integration would (config must exist + be enabled), so the sync/reply
// flow and error paths are exercised for real — only the actual network
// call in hostelworldApiClient.ts is mocked. Real credential validation (API
// key/secret, OAuth, etc. — whatever Hostelworld ends up requiring) goes
// here once real docs are available, reading from Global Settings section
// "hostelworld" the same way expediaAuth.ts/bookingAuth.ts do.
export async function resolveAuth(businessId: string, hotelId: string): Promise<ResolvedHostelworldAuth> {
  const config = await configRepo.findByHotel(businessId, hotelId);
  if (!config) {
    throw new HostelworldAuthError("No Hostelworld configuration found for this property.");
  }
  if (!config.apiEnabled) {
    throw new HostelworldAuthError("Hostelworld integration is disabled for this property.");
  }
  return { propertyId: config.propertyId, hotelId };
}
