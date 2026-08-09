import { config } from "../../config";
import { badRequest } from "../../utils/errors";
import { TokenExpiredError } from "../../platforms/types";

/**
 * Meta (Facebook) OAuth helpers.
 *
 * Token lifetimes:
 *  - short-lived user token: ~1-2 hours
 *  - long-lived user token:  ~60 days (exchanged via fb_exchange_token)
 *  - page access token minted from a LONG-LIVED user token: does not expire
 *    (until the user revokes access or the long-lived token is invalidated)
 */

const GRAPH_BASE = "https://graph.facebook.com/v21.0";

export function metaConfigured(): boolean {
  return Boolean(config.meta.appId && config.meta.appSecret && config.meta.redirectUri);
}

export function buildMetaAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: config.meta.appId,
    redirect_uri: config.meta.redirectUri,
    state,
    scope: [
      "pages_show_list",
      "pages_read_engagement",
      "instagram_basic",
      "instagram_manage_insights",
    ].join(","),
    response_type: "code",
  });
  return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
}

export async function exchangeMetaCode(code: string): Promise<{ shortLivedToken: string }> {
  const params = new URLSearchParams({
    client_id: config.meta.appId,
    client_secret: config.meta.appSecret,
    redirect_uri: config.meta.redirectUri,
    code,
  });
  const res = await fetch(`https://graph.facebook.com/v21.0/oauth/access_token?${params}`);
  const data = (await res.json()) as { access_token?: string; error?: { message: string } };
  if (!res.ok || !data.access_token) {
    throw badRequest(data.error?.message ?? "Meta authorization failed");
  }
  return { shortLivedToken: data.access_token };
}

/** Exchange a short-lived token for a 60-day long-lived user token. */
export async function exchangeForLongLivedToken(shortToken: string): Promise<{
  accessToken: string;
  expiresIn: number;
}> {
  const params = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: config.meta.appId,
    client_secret: config.meta.appSecret,
    fb_exchange_token: shortToken,
  });
  const res = await fetch(`${GRAPH_BASE}/oauth/access_token?${params}`);
  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: { message: string };
  };
  if (!res.ok || !data.access_token) {
    throw badRequest(data.error?.message ?? "Could not extend Meta token lifetime");
  }
  return { accessToken: data.access_token, expiresIn: data.expires_in ?? 5_184_000 };
}

export interface MetaPageInfo {
  id: string;
  name: string;
  accessToken: string;
  instagramBusinessAccount?: { id: string; username?: string } | null;
}

/** List pages (+ linked IG business accounts) for a long-lived user token. */
export async function listPagesAndIgAccounts(userToken: string): Promise<MetaPageInfo[]> {
  const url = `${GRAPH_BASE}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${encodeURIComponent(userToken)}`;
  const res = await fetch(url);
  const data = (await res.json()) as {
    data?: Array<{
      id: string;
      name?: string;
      access_token?: string;
      instagram_business_account?: { id: string; username?: string } | null;
    }>;
    error?: { message: string };
  };
  if (!res.ok) throw badRequest(data.error?.message ?? "Could not list Facebook pages");
  return (data.data ?? [])
    .filter((p) => p.access_token)
    .map((p) => ({
      id: p.id,
      name: p.name ?? `Page ${p.id}`,
      accessToken: p.access_token as string,
      instagramBusinessAccount: p.instagram_business_account ?? null,
    }));
}

/** Regenerate a page access token from a long-lived user token. */
export async function refreshPageToken(userToken: string, pageId: string): Promise<string> {
  const url = `${GRAPH_BASE}/${pageId}?fields=access_token&access_token=${encodeURIComponent(userToken)}`;
  const res = await fetch(url);
  const data = (await res.json()) as { access_token?: string; error?: { message: string } };
  if (!res.ok || !data.access_token) {
    throw badRequest(data.error?.message ?? "Could not refresh page token");
  }
  return data.access_token;
}

/** Thin fetch wrapper that surfaces Meta's error payload. */
export async function metaGet<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const data = (await res.json()) as T & { error?: { message: string; code: number } };
  if (!res.ok || (data as { error?: unknown }).error) {
    const err = data as { error: { message: string; code: number } };
    // code 190 = invalid/expired OAuth token
    if (err.error?.code === 190) throw new TokenExpiredError(err.error.message);
    throw badRequest(err.error?.message ?? "Meta Graph API request failed");
  }
  return data;
}
