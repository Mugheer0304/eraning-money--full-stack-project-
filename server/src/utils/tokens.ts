import crypto from "crypto";
import jwt from "jsonwebtoken";
import { config } from "../config";
import { unauthorized } from "./errors";

interface TokenPayload {
  /** userId */
  sub: string;
  type: "access" | "refresh";
}

export function signAccessToken(userId: string): string {
  return jwt.sign({ type: "access" } as TokenPayload, config.jwt.accessSecret, {
    subject: userId,
    expiresIn: config.jwt.accessExpiresIn,
  });
}

export function signRefreshToken(userId: string): string {
  return jwt.sign({ type: "refresh" } as TokenPayload, config.jwt.refreshSecret, {
    subject: userId,
    expiresIn: `${config.jwt.refreshExpiresInDays}d`,
  });
}

export function verifyAccessToken(token: string): TokenPayload {
  try {
    const payload = jwt.verify(token, config.jwt.accessSecret) as TokenPayload;
    if (payload.type !== "access") throw new Error("wrong type");
    return payload;
  } catch {
    throw unauthorized("Invalid or expired access token");
  }
}

export function verifyRefreshToken(token: string): TokenPayload {
  try {
    const payload = jwt.verify(token, config.jwt.refreshSecret) as TokenPayload;
    if (payload.type !== "refresh") throw new Error("wrong type");
    return payload;
  } catch {
    throw unauthorized("Invalid or expired refresh token");
  }
}

/** Random opaque token (for email verification / password reset). */
export function randomToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

/** SHA-256 digest for storing opaque tokens (so a DB leak doesn't expose them). */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}
