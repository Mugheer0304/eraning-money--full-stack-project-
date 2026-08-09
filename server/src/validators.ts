/**
 * Zod validation schemas for every REST endpoint.
 * Kept in one module so route files stay thin and consistent.
 */
import { z } from "zod";

const platformEnum = z.enum(["youtube", "facebook", "instagram", "adsense"]);

// ── Auth ────────────────────────────────────────────────────

export const registerSchema = z.object({
  email: z.string().email("Enter a valid email address").max(254),
  name: z.string().trim().min(1, "Name is required").max(100),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, "Refresh token is required"),
});

export const verifyEmailSchema = z.object({
  token: z.string().min(1, "Token is required"),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email("Enter a valid email address"),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Token is required"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1, "Name cannot be empty").max(100).optional(),
    currentPassword: z.string().optional(),
    newPassword: z.string().min(8, "Password must be at least 8 characters").max(128).optional(),
  })
  .refine((d) => !d.newPassword || Boolean(d.currentPassword), {
    message: "Current password is required to set a new password",
    path: ["currentPassword"],
  });

// ── Platforms ───────────────────────────────────────────────

export const platformParamSchema = z.object({
  platform: platformEnum,
});

export const connectionParamSchema = z.object({
  connectionId: z.string().min(1),
});

// ── Metrics / earnings ──────────────────────────────────────

export const rangeQuerySchema = z.object({
  rangeDays: z.coerce.number().int().min(1).max(365).default(30),
});

export const trendsQuerySchema = rangeQuerySchema.extend({
  platform: platformEnum.optional(),
});

export const earningsListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  platform: platformEnum.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

// ── Records ─────────────────────────────────────────────────

export const recordsQuerySchema = earningsListQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
});

// ── Reports ─────────────────────────────────────────────────

export const reportQuerySchema = z.object({
  format: z.enum(["csv", "pdf"]).default("csv"),
  scope: z.enum(["metrics", "earnings", "all"]).default("all"),
  platform: platformEnum.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

// ── Chat ────────────────────────────────────────────────────

export const conversationParamSchema = z.object({
  conversationId: z.string().min(1),
});

export const sendMessageSchema = z.object({
  body: z.string().trim().min(1, "Message cannot be empty").max(4000),
});

export const conversationStatusSchema = z.object({
  status: z.enum(["OPEN", "CLOSED"]),
});

// ── Admin ───────────────────────────────────────────────────

export const adminUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().trim().max(100).optional(),
});

export const adminLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export const roleParamSchema = z.object({
  userId: z.string().min(1),
});

export const roleUpdateSchema = z.object({
  role: z.enum(["USER", "ADMIN"]),
});
