import type { AuthTokensDTO } from "@shared/types";

const TOKEN_KEY = "creatorpulse_tokens";

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

export function getStoredTokens(): StoredTokens | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    return raw ? (JSON.parse(raw) as StoredTokens) : null;
  } catch {
    return null;
  }
}

export function storeTokens(tokens: AuthTokensDTO | StoredTokens): void {
  localStorage.setItem(
    TOKEN_KEY,
    JSON.stringify({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken })
  );
}

export function clearTokens(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let refreshPromise: Promise<boolean> | null = null;

/**
 * Exchanges the stored refresh token for a new pair.
 * Returns true on success; clears tokens on failure.
 */
export async function attemptRefresh(): Promise<boolean> {
  const stored = getStoredTokens();
  if (!stored) return false;
  try {
    const res = await fetch("/api/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: stored.refreshToken }),
    });
    if (!res.ok) {
      clearTokens();
      return false;
    }
    const data = (await res.json()) as AuthTokensDTO;
    storeTokens(data);
    return true;
  } catch {
    clearTokens();
    return false;
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  /** Attach the bearer token. Defaults to true. */
  auth?: boolean;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, headers = {}, auth = true } = opts;
  const stored = auth ? getStoredTokens() : null;

  const doFetch = (token?: string) =>
    fetch(path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  let res = await doFetch(stored?.accessToken);

  // One automatic retry after a token refresh on 401.
  if (res.status === 401 && auth && stored) {
    refreshPromise = refreshPromise ?? attemptRefresh().finally(() => {
      refreshPromise = null;
    });
    const refreshed = await refreshPromise;
    if (refreshed) {
      res = await doFetch(getStoredTokens()?.accessToken);
    }
  }

  if (!res.ok) {
    let payload: { error?: { code?: string; message?: string; details?: unknown } } = {};
    try {
      payload = (await res.json()) as typeof payload;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(
      res.status,
      payload.error?.code ?? "REQUEST_FAILED",
      payload.error?.message ?? `Request failed (${res.status})`,
      payload.error?.details
    );
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const apiGet = <T>(path: string) => api<T>(path);
export const apiPost = <T>(path: string, body?: unknown) => api<T>(path, { method: "POST", body });
export const apiPatch = <T>(path: string, body?: unknown) => api<T>(path, { method: "PATCH", body });

/** Fetches a report file and triggers the browser download. */
export async function downloadReport(path: string): Promise<void> {
  const stored = getStoredTokens();
  const doFetch = (token?: string) =>
    fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

  let res = await doFetch(stored?.accessToken);

  // Same refresh-and-retry-once behavior as api().
  if (res.status === 401 && stored) {
    refreshPromise = refreshPromise ?? attemptRefresh().finally(() => {
      refreshPromise = null;
    });
    if (await refreshPromise) {
      res = await doFetch(getStoredTokens()?.accessToken);
    }
  }

  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new ApiError(res.status, "REPORT_FAILED", payload?.error?.message ?? "Could not generate report");
  }
  const blob = await res.blob();
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = disposition.match(/filename="?([^";]+)"?/);
  const filename = match?.[1] ?? "report";
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
