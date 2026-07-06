import crypto from "crypto";

// Shared AES-256-GCM encryption for any channel's stored credentials
// (Booking.com machine account, Expedia API secret, etc.) — one
// implementation, so every integration encrypts/decrypts identically.

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

// ENCRYPTION_KEY can be any length/passphrase — hash it down to a
// deterministic 32-byte key so AES-256 always gets a valid key size.
function deriveKey(): Buffer {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret) {
    throw new Error("ENCRYPTION_KEY is not configured — cannot encrypt/decrypt stored credentials.");
  }
  return crypto.createHash("sha256").update(secret).digest();
}

export function encrypt(plainText: string): string {
  const key = deriveKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [iv.toString("base64"), authTag.toString("base64"), encrypted.toString("base64")].join(".");
}

export function decrypt(payload: string): string {
  const key = deriveKey();
  const [ivB64, tagB64, dataB64] = payload.split(".");
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error("Malformed encrypted payload.");
  }

  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(tagB64, "base64");
  const data = Buffer.from(dataB64, "base64");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString("utf8");
}

export function encryptCredentials(username: string, password: string): string {
  return encrypt(JSON.stringify({ username, password }));
}

export function decryptCredentials(payload: string): { username: string; password: string } {
  return JSON.parse(decrypt(payload)) as { username: string; password: string };
}

export function maskUsername(username: string | null | undefined): string {
  if (!username) return "";
  if (username.length <= 2) return "*".repeat(username.length);
  return `${username.slice(0, 2)}${"*".repeat(Math.max(username.length - 2, 3))}`;
}
