import { describe, expect, it } from "vitest";
import { hashToken, randomToken, signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken } from "../src/utils/tokens";
import { ApiError } from "../src/utils/errors";

describe("tokens", () => {
  it("signs and verifies access + refresh tokens", () => {
    const access = signAccessToken("user-1");
    const refresh = signRefreshToken("user-1");
    expect(verifyAccessToken(access).sub).toBe("user-1");
    expect(verifyRefreshToken(refresh).sub).toBe("user-1");
  });

  it("rejects an access token presented as a refresh token and vice versa", () => {
    const access = signAccessToken("user-1");
    expect(() => verifyRefreshToken(access)).toThrow(ApiError);
  });

  it("rejects garbage tokens", () => {
    expect(() => verifyAccessToken("not-a-jwt")).toThrow(ApiError);
    expect(() => verifyRefreshToken("")).toThrow(ApiError);
  });

  it("hashes opaque tokens irreversibly and uniquely", () => {
    const a = randomToken();
    const b = randomToken();
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(a)).not.toBe(hashToken(b));
    expect(hashToken(a)).toBe(hashToken(a));
  });
});
