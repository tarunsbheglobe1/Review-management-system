import { describe, it, expect, beforeAll } from "vitest";
import { encrypt, decrypt, encryptCredentials, decryptCredentials, maskUsername } from "../utils/encryption";

beforeAll(() => {
  process.env.ENCRYPTION_KEY = "test_encryption_key_for_vitest_32b";
});

describe("bookingcom encryption", () => {
  it("round-trips plain text", () => {
    const cipherText = encrypt("hello booking.com");
    expect(cipherText).not.toBe("hello booking.com");
    expect(decrypt(cipherText)).toBe("hello booking.com");
  });

  it("produces different ciphertext for the same input (random IV)", () => {
    const a = encrypt("same-input");
    const b = encrypt("same-input");
    expect(a).not.toBe(b);
    expect(decrypt(a)).toBe("same-input");
    expect(decrypt(b)).toBe("same-input");
  });

  it("round-trips machine account credentials", () => {
    const blob = encryptCredentials("machine_user", "s3cr3t-p@ss");
    const { username, password } = decryptCredentials(blob);
    expect(username).toBe("machine_user");
    expect(password).toBe("s3cr3t-p@ss");
  });

  it("throws on malformed payloads instead of silently succeeding", () => {
    expect(() => decrypt("not-a-valid-payload")).toThrow();
  });

  it("throws on tampered ciphertext (auth tag mismatch)", () => {
    const cipherText = encrypt("sensitive-data");
    const [iv, tag, data] = cipherText.split(".");
    const tampered = [iv, tag, data.slice(0, -2) + "AA"].join(".");
    expect(() => decrypt(tampered)).toThrow();
  });

  it("masks usernames without leaking the original value", () => {
    expect(maskUsername("machine_user")).toBe("ma**********");
    expect(maskUsername("ab")).toBe("**");
    expect(maskUsername(null)).toBe("");
    expect(maskUsername(undefined)).toBe("");
  });
});
