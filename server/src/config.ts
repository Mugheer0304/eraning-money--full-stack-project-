/**
 * Central environment configuration.
 * Loads .env from the server dir or the repository root, validates
 * required secrets, and exposes typed configuration values.
 */
import dotenv from "dotenv";
import path from "path";
import crypto from "crypto";

dotenv.config({ quiet: true });
dotenv.config({ path: path.resolve(process.cwd(), "../.env"), quiet: true });

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    // Secrets must exist in production; dev mode falls back to placeholders.
    if (process.env.NODE_ENV === "production") {
      throw new Error(`Missing required environment variable: ${name}`);
    }
    return fallback ?? "";
  }
  return value;
}

export const config = {
  nodeEnv: (process.env.NODE_ENV ?? "development") as "development" | "production" | "test",
  isProd: process.env.NODE_ENV === "production",
  appUrl: process.env.APP_URL ?? "http://localhost:8080",
  serverPort: Number(process.env.SERVER_PORT ?? 8080),
  databaseUrl: process.env.DATABASE_URL ?? "postgresql://creator:creator@localhost:5432/creator_dash",
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",

  jwt: {
    accessSecret: required("JWT_ACCESS_SECRET", "dev-access-secret-not-for-production"),
    refreshSecret: required("JWT_REFRESH_SECRET", "dev-refresh-secret-not-for-production"),
    accessExpiresIn: "15m" as const,
    refreshExpiresInDays: 30,
  },

  /** AES-256-GCM key (32 bytes). Derived from hex env var for safety. */
  encryptionKey: (() => {
    const raw = required("ENCRYPTION_KEY", "");
    const hex = raw.replace(/^0x/, "");
    const buf = Buffer.from(hex, "hex");
    // Accept a plain 32-char string as a convenience fallback (hashed).
    return buf.length === 32 ? buf : crypto.createHash("sha256").update(raw || "dev-encryption-key").digest();
  })(),

  smtp: {
    host: process.env.SMTP_HOST ?? "",
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? "",
    pass: process.env.SMTP_PASS ?? "",
    from: process.env.MAIL_FROM ?? "no-reply@creator-dashboard.local",
  },

  google: {
    clientId: process.env.GOOGLE_CLIENT_ID ?? "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    redirectUri: process.env.GOOGLE_REDIRECT_URI ?? "",
  },

  meta: {
    appId: process.env.META_APP_ID ?? "",
    appSecret: process.env.META_APP_SECRET ?? "",
    redirectUri: process.env.META_REDIRECT_URI ?? "",
  },

  syncCron: process.env.SYNC_CRON ?? "0 6 * * *",
  adminEmail: process.env.ADMIN_EMAIL ?? "",

  /** Whether OAuth credentials are configured for a platform group. */
  platformGroupEnabled(group: "google" | "meta"): boolean {
    if (group === "google") return Boolean(config.google.clientId && config.google.clientSecret);
    return Boolean(config.meta.appId && config.meta.appSecret);
  },
};
