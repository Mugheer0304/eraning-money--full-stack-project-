import type { MetricData, PlatformKey } from "../../../shared/types";

/**
 * Platform adapter contract. Each adapter knows how to talk to one
 * platform's official API and returns normalized, persistable data.
 *
 * Adding a new platform (e.g. TikTok) = one new adapter file + a
 * registry entry — no changes to the rest of the system.
 */

export interface SyncAccount {
  accountId: string;
  accountName: string;
}

export interface SyncMetric {
  accountId: string;
  /** Normalized metrics snapshot. */
  data: MetricData;
  /** Day this snapshot represents; null = current point-in-time values. */
  periodStart?: Date;
}

export interface SyncEarning {
  accountId: string;
  date: Date;
  amount: number;
  currency: string;
  source: string;
  metadata?: Record<string, unknown>;
}

/** Decrypted OAuth tokens handed to an adapter. */
export interface TokenBundle {
  accessToken: string;
  refreshToken: string | null;
  /** Access-token expiry as epoch ms when known (Google). */
  expiryDate?: number | null;
}

export interface AdapterSyncResult {
  accounts: SyncAccount[];
  metrics: SyncMetric[];
  earnings: SyncEarning[];
  /** If the adapter refreshed/rotated tokens, return the new ones. */
  tokensOut?: TokenBundle;
}

export interface SyncContext {
  /** External account id for this connection (page id, IG id, channel id). */
  accountId?: string | null;
}

export interface PlatformAdapter {
  key: PlatformKey;
  label: string;
  sync(bundle: TokenBundle, ctx?: SyncContext): Promise<AdapterSyncResult>;
}

/** Thrown when an OAuth access token is expired/invalid (triggers refresh). */
export class TokenExpiredError extends Error {
  constructor(message = "Access token expired") {
    super(message);
    this.name = "TokenExpiredError";
  }
}
