import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "../src/utils/crypto";

describe("crypto (AES-256-GCM token encryption)", () => {
  it("round-trips a token", () => {
    const token = "ya29.some-very-long-google-token";
    const encrypted = encryptSecret(token);
    expect(encrypted).not.toContain(token);
    expect(decryptSecret(encrypted)).toBe(token);
  });

  it("produces unique ciphertext for identical input (random IV)", () => {
    const a = encryptSecret("same-token");
    const b = encryptSecret("same-token");
    expect(a).not.toBe(b);
    expect(decryptSecret(a)).toBe("same-token");
    expect(decryptSecret(b)).toBe("same-token");
  });

  it("returns null on tampered payload", () => {
    const encrypted = encryptSecret("secret-value");
    const tampered = encrypted.slice(0, -4) + "AAAA";
    expect(decryptSecret(tampered)).toBeNull();
  });

  it("returns null on garbage input", () => {
    expect(decryptSecret("not-a-valid-payload")).toBeNull();
    expect(decryptSecret("")).toBeNull();
  });
});
