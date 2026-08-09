import { prisma } from "../db";

/**
 * Writes an audit log entry. Best-effort: failures never break
 * the request that triggered the log.
 */
export async function logAudit(userId: string | null, action: string, details?: unknown): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: { userId, action, details: (details ?? {}) as object },
    });
  } catch (err) {
    console.warn("[audit] failed to write log:", (err as Error).message);
  }
}
