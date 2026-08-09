import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAdmin, requireAuth, type AuthedRequest } from "../middleware/auth";
import { validateBody, validateParams, validateQuery } from "../middleware/validate";
import {
  adminStats,
  listAuditLogs,
  listUsers,
  setUserRole,
  syncEverything,
} from "../services/admin.service";
import {
  adminLogsQuerySchema,
  adminUsersQuerySchema,
  roleParamSchema,
  roleUpdateSchema,
} from "../validators";

const router = Router();
router.use(requireAuth, requireAdmin);

/** Platform-wide numbers for the admin overview. */
router.get(
  "/stats",
  asyncHandler(async (_req, res) => {
    res.json(await adminStats());
  })
);

/** Searchable user list. */
router.get(
  "/users",
  validateQuery(adminUsersQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as { page?: number; pageSize?: number; search?: string };
    res.json(await listUsers(q));
  })
);

/** Promote/demote a user. */
router.patch(
  "/users/:userId/role",
  validateParams(roleParamSchema),
  validateBody(roleUpdateSchema),
  asyncHandler(async (req, res) => {
    const actor = (req as AuthedRequest).user;
    const { userId } = req.params as { userId: string };
    res.json({ user: await setUserRole(actor.id, userId, req.body.role) });
  })
);

/** Audit log feed. */
router.get(
  "/audit-logs",
  validateQuery(adminLogsQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as { page?: number; pageSize?: number };
    res.json(await listAuditLogs(q));
  })
);

/** Force a full sync across every ACTIVE connection. */
router.post(
  "/sync-all",
  asyncHandler(async (req, res) => {
    const actor = (req as AuthedRequest).user;
    res.json(await syncEverything(actor.id));
  })
);

export default router;
