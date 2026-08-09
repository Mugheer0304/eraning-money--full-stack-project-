import { prisma } from "../db";
import { cacheDel, cacheGet, cacheSet } from "../redis";
import { badRequest } from "../utils/errors";
import { encryptSecret } from "../utils/crypto";
import { randomToken } from "../utils/tokens";
import { platformEnum, platformKey } from "../platforms/mapping";
import { PLATFORM_META, type PlatformKey } from "../../../shared/types";
import {
  buildGoogleAuthUrl,
  exchangeGoogleCode,
  googleConfigured,
} from "./oauth/google.service";
import {
  buildMetaAuthUrl,
  exchangeForLongLivedToken,
  exchangeMetaCode,
  listPagesAndIgAccounts,
  metaConfigured,
} from "./oauth/meta.service";
import { syncConnection } from "./sync.service";

const STATE_TTL_SECONDS = 600;
const GOOGLE_PLATFORM_SCOPE: Partial<Record<PlatformKey, string[]>> = {
  youtube: ["https://www.googleapis.com/auth/youtube.readonly", "https://www.googleapis.com/auth/yt-analytics.readonly"],
  adsense: ["https://www.googleapis.com/auth/adsense.readonly"],
};

export function platformEnabled(key: PlatformKey): boolean {
  const group = PLATFORM_META[key].group;
  return group === "google" ? googleConfigured() : metaConfigured();
}

/** Build the OAuth authorization URL and stash state for the callback. */
export async function startOAuth(userId: string, key: PlatformKey): Promise<string> {
  if (!platformEnabled(key)) {
    throw badRequest(`OAuth is not configured for ${PLATFORM_META[key].label} on this server`);
  }
  const state = randomToken();
  await cacheSet(`oauth:state:${state}`, { userId, platform: key }, STATE_TTL_SECONDS);

  return PLATFORM_META[key].group === "google"
    ? buildGoogleAuthUrl(state)
    : buildMetaAuthUrl(state);
}

/**
 * Handle the OAuth callback (code + state). The platform is read
 * from the stored state so one callback URL works for every platform
 * in a group (Google → YouTube/AdSense, Meta → Facebook/Instagram).
 */
export async function completeOAuth(code: string, state: string): Promise<void> {
  const stored = await cacheGet<{ userId: string; platform: PlatformKey }>(`oauth:state:${state}`);
  if (!stored) throw badRequest("Invalid or expired OAuth state. Please try connecting again.");
  await cacheDel(`oauth:state:${state}`);
  const key = stored.platform;

  if (PLATFORM_META[key].group === "google") {
    await connectGoogleAccount(stored.userId, key, code);
  } else {
    await connectMetaAccounts(stored.userId, code);
  }
}

async function connectGoogleAccount(userId: string, key: PlatformKey, code: string): Promise<void> {
  const tokens = await exchangeGoogleCode(code);
  const requiredScopes = GOOGLE_PLATFORM_SCOPE[key] ?? [];
  const granted = new Set(tokens.grantedScopes);
  const missing = requiredScopes.filter((s) => !granted.has(s));
  if (missing.length > 0) {
    throw badRequest(
      `You did not grant the required ${PLATFORM_META[key].label} permission. Please reconnect and approve all requested scopes.`
    );
  }

  const connection = await prisma.platformConnection.create({
    data: {
      userId,
      platform: platformEnum(key),
      accessTokenEnc: encryptSecret(tokens.accessToken),
      refreshTokenEnc: tokens.refreshToken ? encryptSecret(tokens.refreshToken) : null,
      tokenExpiresAt: tokens.expiryDate ? new Date(tokens.expiryDate) : null,
      scopes: tokens.grantedScopes,
      status: "ACTIVE",
    },
  });

  // First sync discovers the account (channel / AdSense publisher id) and pulls data.
  await syncConnection(connection);
}

async function connectMetaAccounts(userId: string, code: string): Promise<void> {
  const { shortLivedToken } = await exchangeMetaCode(code);
  const longLived = await exchangeForLongLivedToken(shortLivedToken);
  const pages = await listPagesAndIgAccounts(longLived.accessToken);

  if (pages.length === 0) {
    throw badRequest(
      "No Facebook Pages found for this account. Create a Page and connect it to the app before trying again."
    );
  }

  const userTokenEnc = encryptSecret(longLived.accessToken);
  const accessTokenEnc = (pageToken: string) => encryptSecret(pageToken);

  const connections: { id: string }[] = [];
  for (const page of pages) {
    connections.push(
      await upsertMetaConnection({
        userId,
        platform: "FACEBOOK",
        accountId: page.id,
        accountName: page.name,
        accessTokenEnc: accessTokenEnc(page.accessToken),
        userTokenEnc,
      })
    );
    if (page.instagramBusinessAccount) {
      connections.push(
        await upsertMetaConnection({
          userId,
          platform: "INSTAGRAM",
          accountId: page.instagramBusinessAccount.id,
          accountName: page.instagramBusinessAccount.username
            ? `@${page.instagramBusinessAccount.username}`
            : "Instagram account",
          accessTokenEnc: accessTokenEnc(page.accessToken),
          userTokenEnc,
        })
      );
    }
  }

  // Pull data for every discovered account.
  const full = await prisma.platformConnection.findMany({
    where: { id: { in: connections.map((c) => c.id) } },
  });
  await Promise.all(full.map((conn) => syncConnection(conn)));
}

async function upsertMetaConnection(args: {
  userId: string;
  platform: "FACEBOOK" | "INSTAGRAM";
  accountId: string;
  accountName: string;
  accessTokenEnc: string;
  userTokenEnc: string;
}): Promise<{ id: string }> {
  return prisma.platformConnection.upsert({
    where: {
      userId_platform_accountId: {
        userId: args.userId,
        platform: args.platform,
        accountId: args.accountId,
      },
    },
    create: {
      userId: args.userId,
      platform: args.platform,
      accountId: args.accountId,
      accountName: args.accountName,
      accessTokenEnc: args.accessTokenEnc,
      refreshTokenEnc: args.userTokenEnc,
      status: "ACTIVE",
    },
    update: {
      accountName: args.accountName,
      accessTokenEnc: args.accessTokenEnc,
      refreshTokenEnc: args.userTokenEnc,
      status: "ACTIVE",
      lastError: null,
    },
    select: { id: true },
  });
}

/** Delete a connection (revokes access locally). */
export async function disconnectConnection(userId: string, connectionId: string): Promise<void> {
  const conn = await prisma.platformConnection.findUnique({ where: { id: connectionId } });
  if (!conn || conn.userId !== userId) throw badRequest("Connection not found");
  await prisma.platformConnection.delete({ where: { id: connectionId } });
}

export async function listConnections(userId: string) {
  return prisma.platformConnection.findMany({
    where: { userId },
    orderBy: [{ platform: "asc" }, { createdAt: "desc" }],
    select: {
      id: true,
      platform: true,
      accountId: true,
      accountName: true,
      status: true,
      lastSyncAt: true,
      lastError: true,
      createdAt: true,
    },
  });
}

/** Public platform status overview for the current user. */
export async function getPlatformStatus(userId: string) {
  const connections = await listConnections(userId);
  return (Object.keys(PLATFORM_META) as PlatformKey[]).map((key) => {
    const conns = connections
      .filter((c) => platformKey(c.platform) === key)
      .map((c) => ({
        id: c.id,
        platform: key,
        accountId: c.accountId,
        accountName: c.accountName,
        status: c.status,
        lastSyncAt: c.lastSyncAt ? c.lastSyncAt.toISOString() : null,
        lastError: c.lastError,
        createdAt: c.createdAt.toISOString(),
      }));
    return {
      key,
      group: PLATFORM_META[key].group,
      label: PLATFORM_META[key].label,
      enabled: platformEnabled(key),
      connected: conns.some((c) => c.status === "ACTIVE"),
      connections: conns,
    };
  });
}
