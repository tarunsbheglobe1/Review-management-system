// Moved to a shared, channel-agnostic location (backend/src/utils/encryption.ts)
// now that Expedia needs the exact same AES-256-GCM helpers — re-exported here
// so existing imports throughout the bookingcom module keep working unchanged.
export * from "../../../utils/encryption";
