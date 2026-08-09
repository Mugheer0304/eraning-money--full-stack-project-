import { prisma } from "../db";
import { badRequest, notFound } from "../utils/errors";
import { startOfDayUtc } from "../utils/dates";
import { toUserDTO } from "./auth.service";
import { syncAllConnections } from "./sync.service";
import { logAudit } from "../utils/audit";
import type { AdminStatsDTO, Paginated, UserDTO } from "../../../shared/types";

/** Aggregate platform-wide numbers for the admin dashboard. */
export async function adminStats(): Promise<AdminStatsDTO> {
  const todayStart = startOfDayUtc(new Date());
  const [
    totalUsers,
    adminUsers,
    totalConnections,
    activeConnections,
    earningsAgg,
    syncsToday,
    openConversations,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { role: "ADMIN" } }),
    prisma.platformConnection.count(),
    prisma.platformConnection.count({ where: { status: "ACTIVE" } }),
    prisma.earningRecord.aggregate({ _sum: { amount: true } }),
    prisma.metricSnapshot.count({ where: { syncedAt: { gte: todayStart } } }),
    prisma.conversation.count({ where: { status: "OPEN" } }),
  ]);

  return {
    totalUsers,
    adminUsers,
    totalConnections,
    activeConnections,
    earningsTotal: Number(earningsAgg._sum.amount ?? 0),
    earningsCurrency: "USD",
    syncsToday,
    openConversations,
  };
}

export interface AdminUserRow extends UserDTO {
  connectionCount: number;
  conversationCount: number;
}

export async function listUsers(opts: {
  page?: number;
  pageSize?: number;
  search?: string;
} = {}): Promise<Paginated<AdminUserRow>> {
  const page = Math.max(opts.page ?? 1, 1);
  const pageSize = Math.min(Math.max(opts.pageSize ?? 50, 1), 200);
  const search = opts.search?.trim();

  const where = search
    ? {
        OR: [
          { email: { contains: search, mode: "insensitive" as const } },
          { name: { contains: search, mode: "insensitive" as const } },
        ],
      }
    : {};

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      include: { _count: { select: { connections: true, conversations: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.user.count({ where }),
  ]);

  return {
    items: users.map((u) => ({
      ...toUserDTO(u),
      connectionCount: u._count.connections,
      conversationCount: u._count.conversations,
    })),
    total,
    page,
    pageSize,
  };
}

/** Promote/demote a user (admins cannot change their own role). */
export async function setUserRole(
  actorId: string,
  targetUserId: string,
  role: "USER" | "ADMIN"
): Promise<UserDTO> {
  if (actorId === targetUserId) throw badRequest("You cannot change your own role");
  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) throw notFound("User not found");
  const updated = await prisma.user.update({ where: { id: targetUserId }, data: { role } });
  await logAudit(actorId, "admin.setRole", {
    targetUserId,
    from: target.role,
    to: role,
  });
  return toUserDTO(updated);
}

export interface AuditLogRow {
  id: string;
  userId: string | null;
  userEmail: string | null;
  action: string;
  details: unknown;
  createdAt: string;
}

export async function listAuditLogs(opts: {
  page?: number;
  pageSize?: number;
} = {}): Promise<Paginated<AuditLogRow>> {
  const page = Math.max(opts.page ?? 1, 1);
  const pageSize = Math.min(Math.max(opts.pageSize ?? 50, 1), 200);

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      include: { user: { select: { email: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.auditLog.count(),
  ]);

  return {
    items: logs.map((l) => ({
      id: l.id,
      userId: l.userId,
      userEmail: l.user?.email ?? null,
      action: l.action,
      details: l.details,
      createdAt: l.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize,
  };
}

/** Trigger a full platform sync for every ACTIVE connection. */
export async function syncEverything(actorId: string) {
  const result = await syncAllConnections();
  await logAudit(actorId, "admin.syncAll", result);
  return result;
}
