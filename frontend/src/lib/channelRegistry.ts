// Single source of truth for the unified Super Admin "Channels" page.
// Adding a 9th real OTA integration only means adding one entry here (once
// its backend module exists, following the same pattern as the entries
// below) — the Channels page itself needs no changes.
import {
  superAdminBookingApi, superAdminExpediaApi, superAdminAgodaApi,
  superAdminTripAdvisorApi, superAdminAirbnbApi,
} from "./api";

export interface ChannelField {
  key: string;
  label: string;
  type: "text" | "password";
  optional?: boolean;
  placeholder?: string;
}

export interface ChannelSearchResult {
  id: string;
  name: string;
  subtitle?: string;
}

export interface ChannelAdapter {
  getConnections: () => Promise<{ data: { data: any[] } }>;
  createProperty: (data: Record<string, unknown>) => Promise<any>;
  updateProperty: (id: string, data: Record<string, unknown>) => Promise<any>;
  deleteProperty: (id: string) => Promise<any>;
  testConnection: (id: string) => Promise<any>;
  forceSync: (id: string) => Promise<any>;
  enable: (id: string) => Promise<any>;
  disable: (id: string) => Promise<any>;
  getLogs: (id: string) => Promise<any>;
  // Optional — only channels with a "find the ID by name" endpoint (e.g.
  // TripAdvisor's Location Search) implement this. When present,
  // ChannelPropertyModal shows a "Search by name" picker instead of a bare
  // ID text field.
  search?: (query: string) => Promise<{ data: { data: any[] } }>;
  // Optional — only Airbnb implements this (runs its Reviews API feature
  // certification test cases). When present, ChannelPropertyTable shows an
  // extra "Run certification check" action.
  certificationCheck?: (id: string) => Promise<any>;
}

export type ChannelStatusMode = "available" | "oauth" | "comingSoon";

export interface ChannelDef {
  key: string;
  label: string;
  logo: string;
  mode: ChannelStatusMode;
  idField: "hotelId" | "propertyId";
  idLabel: string;
  extraFields: ChannelField[];
  apiVersion: string;
  adapter?: ChannelAdapter;
  note?: string;
}

export const CHANNELS: ChannelDef[] = [
  {
    key: "booking", label: "Booking.com", logo: "🅱️", mode: "available",
    idField: "hotelId", idLabel: "Hotel ID", apiVersion: "Connectivity XML / Token API",
    extraFields: [
      { key: "username", label: "Machine Account Username", type: "text", optional: true, placeholder: "Leave blank to use platform default" },
      { key: "password", label: "Machine Account Password", type: "password", optional: true, placeholder: "Leave blank to use platform default" },
    ],
    adapter: superAdminBookingApi,
    note: "Optional per-property machine account — only needed if this property has its own dedicated Booking.com Connectivity account instead of the shared platform account.",
  },
  {
    key: "expedia", label: "Expedia", logo: "🅴", mode: "available",
    idField: "propertyId", idLabel: "Property ID", apiVersion: "Rapid Supply GraphQL v3",
    extraFields: [], adapter: superAdminExpediaApi,
    note: "Auth uses the platform-wide Expedia Partner Central key/secret (Global Settings) — no per-property credentials. Replies save locally only; Expedia's API has no submit-response endpoint.",
  },
  {
    key: "agoda", label: "Agoda", logo: "🅰️", mode: "available",
    idField: "propertyId", idLabel: "Property ID (Agoda's mhotel_id)", apiVersion: "Datafeeds getfeed (feed_id=12)",
    extraFields: [], adapter: superAdminAgodaApi,
    note: "Auth uses the platform-wide Agoda API key or token+site ID (Global Settings) — no per-property credentials. Reviews are read-only from Agoda's feed; replies save locally only since Agoda's feed API has no reply-submission endpoint.",
  },
  {
    key: "makemytrip", label: "MakeMyTrip", logo: "🅼", mode: "comingSoon",
    idField: "propertyId", idLabel: "Property ID", apiVersion: "-", extraFields: [],
  },
  {
    key: "goibibo", label: "Goibibo", logo: "🅖", mode: "comingSoon",
    idField: "propertyId", idLabel: "Property ID", apiVersion: "-", extraFields: [],
  },
  {
    key: "google", label: "Google Hotels", logo: "🅶", mode: "oauth",
    idField: "propertyId", idLabel: "Location ID", apiVersion: "Business Profile / Places API",
    extraFields: [],
    note: "Google connects per-tenant via OAuth (Business Profile), not a Tenant+ID form — manage it from that tenant's own Settings → Google Integration screen.",
  },
  {
    key: "ctrip", label: "Ctrip", logo: "🅒", mode: "comingSoon",
    idField: "propertyId", idLabel: "Property ID", apiVersion: "-", extraFields: [],
  },
  {
    key: "tripadvisor", label: "TripAdvisor", logo: "🅣", mode: "available",
    idField: "propertyId", idLabel: "Location ID", apiVersion: "Terra API (locations/{id}/reviews)",
    extraFields: [
      {
        key: "reviewUrl", label: "Write-a-Review URL", type: "text", optional: true,
        placeholder: "https://www.tripadvisor.com/UserReviewEdit-g...-d...-....html",
      },
    ],
    adapter: {
      ...superAdminTripAdvisorApi,
      // Normalizes Terra's nested search result shape
      // ({ location: { id, names[], addresses[] } }) into the generic
      // {id, name, subtitle} the Add/Edit modal's picker renders.
      search: async (query: string) => {
        const res = await superAdminTripAdvisorApi.search(query, "HOTEL");
        const raw: any[] = res.data?.data ?? [];
        const normalized: ChannelSearchResult[] = raw.map((r) => {
          const loc = r.location ?? {};
          const names: any[] = loc.names ?? [];
          const name = names.find((n) => n.primary)?.value ?? names[0]?.value ?? "Unknown location";
          const address = (loc.addresses ?? [])[0];
          return {
            id: String(loc.id ?? ""),
            name,
            subtitle: address ? (address.formatted || [address.city, address.country_name].filter(Boolean).join(", ")) : undefined,
          };
        });
        return { data: { data: normalized } };
      },
    },
    note: "Auth uses the platform-wide TripAdvisor Terra API key (Global Settings, sent as an X-API-KEY header) — no per-property credentials. Real incremental sync via a since-date filter; replies save locally only since Terra's API has no reply-submission endpoint. Paste the property's real \"Write a Review\" page URL from tripadvisor.com into Review URL — it auto-generates that tenant's QR code (Settings → QR Codes) and can't be edited from the tenant side.",
  },
  {
    key: "airbnb", label: "Airbnb", logo: "🅰", mode: "available",
    idField: "propertyId", idLabel: "Listing ID", apiVersion: "Partner Reviews API (listing_reviews)",
    extraFields: [
      { key: "oauthToken", label: "OAuth Token (X-Airbnb-OAuth-Token)", type: "password", placeholder: "Paste the listing owner's own access token" },
    ],
    adapter: superAdminAirbnbApi,
    note: "Airbnb only accepts the listing owner's own OAuth token — there's no platform-wide fallback like Booking.com/Expedia/Agoda, so a token is required per listing (get it from Airbnb's partner OAuth flow, outside this app). Replies are pushed for real via Airbnb's reviewee_response field, unlike Agoda/TripAdvisor's read-only feeds.",
  },
  {
    key: "custom", label: "Custom OTA", logo: "🅧", mode: "comingSoon",
    idField: "propertyId", idLabel: "Property ID", apiVersion: "-", extraFields: [],
    note: "Onboarding a brand-new OTA that has no dedicated backend module yet requires a small engineering change (one module, following the existing pattern) before it can appear here as \"Available\".",
  },
];

export const channelByKey = (key: string) => CHANNELS.find((c) => c.key === key);
