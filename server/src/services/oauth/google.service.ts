import { OAuth2Client } from "google-auth-library";
import { config } from "../../config";
import { badRequest } from "../../utils/errors";
import type { TokenBundle } from "../../platforms/types";

/**
 * One Google OAuth app covers YouTube AND AdSense.
 * Scopes requested on the consent screen (user can grant all or a subset).
 */
const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
  "https://www.googleapis.com/auth/adsense.readonly",
];

export function googleConfigured(): boolean {
  return Boolean(config.google.clientId && config.google.clientSecret && config.google.redirectUri);
}

export function buildGoogleAuthUrl(state: string): string {
  const client = new OAuth2Client(config.google.clientId, config.google.clientSecret, config.google.redirectUri);
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: GOOGLE_SCOPES,
    include_granted_scopes: true,
    state,
  });
}

export interface GoogleTokens {
  accessToken: string;
  refreshToken: string | null;
  expiryDate: number | null;
  grantedScopes: string[];
}

export async function exchangeGoogleCode(code: string): Promise<GoogleTokens> {
  const client = new OAuth2Client(config.google.clientId, config.google.clientSecret, config.google.redirectUri);
  const { tokens } = await client.getToken(code);
  if (!tokens.access_token) throw badRequest("Google did not return an access token");

  let grantedScopes: string[] = [];
  try {
    const info = await client.getTokenInfo(tokens.access_token);
    grantedScopes = info.scopes ?? [];
  } catch {
    grantedScopes = (tokens.scope ?? "").split(/\s+/).filter(Boolean);
  }

  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? null,
    expiryDate: tokens.expiry_date ?? null,
    grantedScopes,
  };
}

/**
 * Wraps a Google API call with an OAuth2Client that transparently
 * refreshes the access token when expired. Returns the response data
 * plus the (possibly refreshed) credentials.
 */
export async function withGoogleClient<T>(
  bundle: TokenBundle,
  fn: (client: OAuth2Client) => Promise<T>
): Promise<{ data: T; tokensOut: TokenBundle }> {
  const client = new OAuth2Client(config.google.clientId, config.google.clientSecret, config.google.redirectUri);
  client.setCredentials({
    access_token: bundle.accessToken,
    refresh_token: bundle.refreshToken ?? undefined,
    expiry_date: bundle.expiryDate ?? undefined,
    token_type: "Bearer",
  });

  const data = await fn(client);

  const creds = client.credentials;
  return {
    data,
    tokensOut: {
      accessToken: creds.access_token ?? bundle.accessToken,
      refreshToken: bundle.refreshToken,
      expiryDate: creds.expiry_date ?? bundle.expiryDate,
    },
  };
}

/** Number of a given scope granted (for capability checks). */
export function hasScope(grantedScopes: string[], scope: string): boolean {
  return grantedScopes.includes(scope);
}
