import { prisma } from "../db";
import { Prisma, type PlatformConnection } from "@prisma/client";
import { decryptSecret, encryptSecret } from "../utils/crypto";
import { getAdapter } from "../platforms/registry";
import { platformEnum, platformKey } from "../platforms/mapping";
import { TokenExpiredError, type AdapterSyncResult } from "../platforms/types";
import { MetaAdapter } from "../platforms/meta.adapter";
import type { PlatformKey } from "../../../shared/types";

export interface SyncOutcome {
  connectionId: string;
  ok: boolean;
  error?: string;
  syncedAt: Date;
}

interface DecryptedTokens {
  accessToken: string;
  refreshToken: string | null;
}

export function decryptConnectionTokens(conn: PlatformConnection): DecryptedTokens | null {
  const accessToken = decryptSecret(conn.accessTokenEnc);
  if (!accessToken) return null;
  const refreshToken = conn.refreshTokenEnc ? decryptSecret(conn.refreshTokenEnc) : null;
  return { accessToken, refreshToken };
}

/**
 * Runs one adapter sync for a connection and persists the results:
 *  - upserts discovered accounts as connections
 *  - appends an immutable metric snapshot (full history is kept)
 *  - upserts daily earning records (idempotent per day)
 *  - persists any rotated/refreshed tokens
 */
export async function syncConnection(conn: PlatformConnection): Promise<SyncOutcome> {
  const adapter = getAdapter(platformKey(conn.platform));
  const now = new Date();

  try {
    const tokens = decryptConnectionTokens(conn);
    if (!tokens) {
      throw new TokenExpiredError("Could not decrypt stored tokens");
    }

    let result: AdapterSyncResult;
    try {
      result = await adapter.sync(tokens, { accountId: conn.accountId });
    } catch (err) {
      // One retry after refreshing a Meta page token from the long-lived user token.
      if (
        err instanceof TokenExpiredError &&
        conn.refreshTokenEnc &&
        (conn.platform === "FACEBOOK" || conn.platform === "INSTAGRAM") &&
        conn.accountId
      ) {
        const userToken = decryptSecret(conn.refreshTokenEnc);
        if (!userToken) throw err;
        const meta = new MetaAdapter(conn.platform === "FACEBOOK" ? "facebook" : "instagram");
        const freshPageToken = await meta.refreshPageAccessToken(userToken, conn.accountId);
        result = await adapter.sync(
          { accessToken: freshPageToken, refreshToken: userToken },
          { accountId: conn.accountId }
        );
        result.tokensOut = { accessToken: freshPageToken, refreshToken: userToken };
      } else {
        throw err;
      }
    }

    // Persist rotated tokens BEFORE persisting results, and update the local
    // object too, so any account rows created by persistSyncResult inherit the
    // fresh token instead of a stale one.
    const out = result.tokensOut;
    if (out && out.accessToken && out.accessToken !== tokens.accessToken) {
      conn.accessTokenEnc = encryptSecret(out.accessToken);
      conn.tokenExpiresAt = out.expiryDate ? new Date(out.expiryDate) : conn.tokenExpiresAt;
      await prisma.platformConnection.update({
        where: { id: conn.id },
        data: {
          accessTokenEnc: conn.accessTokenEnc,
          tokenExpiresAt: conn.tokenExpiresAt,
        },
      });
    }

    await persistSyncResult(conn, result);

    await prisma.platformConnection.update({
      where: { id: conn.id },
      data: { status: "ACTIVE", lastError: null, lastSyncAt: now },
    });

    return { connectionId: conn.id, ok: true, syncedAt: now };
  } catch (err) {
    const message = (err as Error).message || "Unknown sync error";
    await prisma.platformConnection.update({
      where: { id: conn.id },
      data: {
        status: err instanceof TokenExpiredError ? "EXPIRED" : "ERROR",
        lastError: message,
        lastSyncAt: now,
      },
    });
    return { connectionId: conn.id, ok: false, error: message, syncedAt: now };
  }
}

async function persistSyncResult(conn: PlatformConnection, result: AdapterSyncResult): Promise<void> {
  const now = new Date();
  const platform = conn.platform;

  for (const acc of result.accounts) {
    // Find or create the connection row for this external account.
    let target = conn;
    if (acc.accountId !== conn.accountId) {
      const unique = {
        userId: conn.userId,
        platform,
        accountId: acc.accountId,
      };
      target = await prisma.platformConnection.upsert({
        where: { userId_platform_accountId: unique },
        create: {
          ...unique,
          accountName: acc.accountName,
          accessTokenEnc: conn.accessTokenEnc,
          refreshTokenEnc: conn.refreshTokenEnc,
          tokenExpiresAt: conn.tokenExpiresAt,
          status: "ACTIVE",
        },
        update: {
          accountName: acc.accountName,
          accessTokenEnc: conn.accessTokenEnc,
          refreshTokenEnc: conn.refreshTokenEnc,
          tokenExpiresAt: conn.tokenExpiresAt,
          status: "ACTIVE",
          lastError: null,
        },
      });
    } else {
      target = await prisma.platformConnection.update({
        where: { id: conn.id },
        data: { accountName: acc.accountName, status: "ACTIVE", lastError: null },
      });
    }

    // Append immutable metric history.
    for (const metric of result.metrics.filter((m) => m.accountId === acc.accountId)) {
      await prisma.metricSnapshot.create({
        data: {
          userId: conn.userId,
          connectionId: target.id,
          platform,
          periodStart: metric.periodStart ?? null,
          data: metric.data as object,
        },
      });
    }

    // Upsert daily earnings (idempotent per connection+day+source).
    for (const earning of result.earnings.filter((e) => e.accountId === acc.accountId)) {
      await prisma.earningRecord.upsert({
        where: {
          connectionId_date_source: {
            connectionId: target.id,
            date: earning.date,
            source: earning.source,
          },
        },
        create: {
          userId: conn.userId,
          connectionId: target.id,
          platform,
          date: earning.date,
          amount: earning.amount,
          currency: earning.currency,
          source: earning.source,
          metadata: (earning.metadata ?? {}) as Prisma.InputJsonValue,
        },
        update: {
          amount: earning.amount,
          currency: earning.currency,
          metadata: (earning.metadata ?? {}) as Prisma.InputJsonValue,
        },
      });
    }
  }

}

/** Sync every ACTIVE connection belonging to a user. */
export async function syncUserConnections(userId: string): Promise<SyncOutcome[]> {
  const connections = await prisma.platformConnection.findMany({
    where: { userId, status: "ACTIVE" },
  });
  const outcomes: SyncOutcome[] = [];
  for (const conn of connections) {
    outcomes.push(await syncConnection(conn));
  }
  return outcomes;
}

/** Sync every ACTIVE connection across all users (admin/cron). */
export async function syncAllConnections(): Promise<{ total: number; ok: number; failed: number }> {
  const connections = await prisma.platformConnection.findMany({ where: { status: "ACTIVE" } });
  let ok = 0;
  for (const conn of connections) {
    const outcome = await syncConnection(conn);
    if (outcome.ok) ok += 1;
  }
  return { total: connections.length, ok, failed: connections.length - ok };
}
