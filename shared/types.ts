/**
 * Shared API contracts between the client and server.
 * Keep this file dependency-free so both sides can import it.
 */

// ── Platform definitions ─────────────────────────────────────

export type PlatformKey = "youtube" | "facebook" | "instagram" | "adsense";
export type PlatformGroup = "google" | "meta";

export const PLATFORM_META: Record<PlatformKey, { group: PlatformGroup; label: string }> = {
  youtube: { group: "google", label: "YouTube" },
  facebook: { group: "meta", label: "Facebook" },
  instagram: { group: "meta", label: "Instagram" },
  adsense: { group: "google", label: "Google AdSense" },
};

export const PLATFORM_KEYS: PlatformKey[] = ["youtube", "facebook", "instagram", "adsense"];

// ── Users & roles ────────────────────────────────────────────

export type Role = "USER" | "ADMIN";

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  role: Role;
  emailVerified: boolean;
  createdAt: string;
}

// ── Platform connections ─────────────────────────────────────

export type ConnectionStatus = "ACTIVE" | "EXPIRED" | "REVOKED" | "ERROR";

export interface ConnectionDTO {
  id: string;
  platform: PlatformKey;
  accountId: string | null;
  accountName: string | null;
  status: ConnectionStatus;
  lastSyncAt: string | null;
  lastError: string | null;
  createdAt: string;
}

export interface PlatformDef {
  key: PlatformKey;
  group: PlatformGroup;
  label: string;
  /** Whether OAuth credentials are configured server-side for this platform. */
  enabled: boolean;
  /** Whether the current user has at least one active connection. */
  connected: boolean;
  connections: ConnectionDTO[];
}

// ── Metrics ──────────────────────────────────────────────────

/** Normalized metric payload returned by platform adapters. */
export interface MetricData {
  followers?: number;
  subscribers?: number;
  views?: number;
  impressions?: number;
  reach?: number;
  engagement?: number;
  watchMinutes?: number;
  videos?: number;
  clicks?: number;
  pageRpm?: number;
  earnings?: number;
}

export interface MetricSnapshotDTO {
  id: string;
  platform: PlatformKey;
  accountName: string | null;
  data: MetricData;
  syncedAt: string;
}

// ── Earnings ─────────────────────────────────────────────────

export interface EarningRecordDTO {
  id: string;
  platform: PlatformKey;
  accountName: string | null;
  date: string;
  amount: number;
  currency: string;
  source: string;
}

export interface EarningsSummaryDTO {
  total: number;
  currency: string;
  /** Earnings per platform within the requested range. */
  byPlatform: { platform: PlatformKey; label: string; amount: number }[];
  /** Bucketed trend for charts. */
  trend: { date: string; total: number; byPlatform: Record<string, number> }[];
}

// ── Dashboard overview / trends ──────────────────────────────

export interface OverviewDTO {
  followers: number;
  views: number;
  engagement: number;
  earningsTotal: number;
  earningsCurrency: string;
  earningsRangeLabel: string;
  lastSyncAt: string | null;
  activeConnections: number;
  platforms: {
    platform: PlatformKey;
    label: string;
    connected: boolean;
    followers: number;
    views: number;
    earnings: number;
  }[];
}

export interface TrendPoint {
  date: string;
  /** Keyed by metric name, e.g. { views: 123, earnings: 4.5 } */
  values: Record<string, number>;
}

// ── Records (persistent history) ─────────────────────────────

export type RecordKind = "metrics" | "earnings";

export interface RecordItemDTO {
  id: string;
  kind: RecordKind;
  platform: PlatformKey;
  accountName: string | null;
  /** ISO date the record belongs to. */
  date: string;
  /** Metric values (metrics kind) or amount summary (earnings kind). */
  data: Record<string, number | string>;
  syncedAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

// ── Chat ─────────────────────────────────────────────────────

export type ConversationStatus = "OPEN" | "CLOSED";

export interface ConversationDTO {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  status: ConversationStatus;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  unreadForUser: number;
  unreadForAdmin: number;
}

export interface MessageDTO {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

// ── Admin ────────────────────────────────────────────────────

export interface AdminStatsDTO {
  totalUsers: number;
  adminUsers: number;
  totalConnections: number;
  activeConnections: number;
  earningsTotal: number;
  earningsCurrency: string;
  syncsToday: number;
  openConversations: number;
}

// ── Reports ──────────────────────────────────────────────────

export type ReportFormat = "csv" | "pdf";
export type ReportScope = "metrics" | "earnings" | "all";

// ── API error contract ───────────────────────────────────────

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

// ── Auth payloads ────────────────────────────────────────────

export interface AuthTokensDTO {
  accessToken: string;
  refreshToken: string;
  user: UserDTO;
}
