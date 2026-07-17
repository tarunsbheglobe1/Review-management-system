import { decrypt } from "../../../utils/encryption";
import * as configRepo from "../repositories/airbnbConfigRepository";

export class AirbnbAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AirbnbAuthError";
  }
}

const DEFAULT_BASE_URL = "https://api.airbnb.com/v2";

export interface ResolvedAirbnbAuth {
  propertyId: string; // Airbnb's listing_id
  hotelId: string;
  baseUrl: string;
  oauthToken: string; // X-Airbnb-OAuth-Token header value — the listing owner's own token
}

// Airbnb explicitly documents that reviews can only be retrieved with the
// listing owner's own access token — a co-host's (or any platform-wide)
// token gets a 403. So, unlike Booking.com/Expedia/Agoda/TripAdvisor, there
// is no Global Settings fallback here: every property must carry its own
// token, entered by the tenant/Super Admin after completing Airbnb's
// partner OAuth flow outside this app.
export async function resolveAuth(businessId: string, hotelId: string): Promise<ResolvedAirbnbAuth> {
  const config = await configRepo.findByHotel(businessId, hotelId);
  if (!config) {
    throw new AirbnbAuthError("No Airbnb configuration found for this property.");
  }
  if (!config.apiEnabled) {
    throw new AirbnbAuthError("Airbnb integration is disabled for this property.");
  }
  if (!config.oauthTokenEncrypted) {
    throw new AirbnbAuthError("No Airbnb OAuth token configured for this property — add the listing owner's access token in the Super Admin console.");
  }

  return {
    propertyId: config.propertyId,
    hotelId,
    baseUrl: DEFAULT_BASE_URL,
    oauthToken: decrypt(config.oauthTokenEncrypted),
  };
}
