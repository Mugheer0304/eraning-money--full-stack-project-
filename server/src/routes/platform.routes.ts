import { Router } from "express";
import { config } from "../config";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth, type AuthedRequest } from "../middleware/auth";
import { validateParams } from "../middleware/validate";
import { rateLimiter } from "../middleware/rateLimit";
import {
  completeOAuth,
  disconnectConnection,
  getPlatformStatus,
  startOAuth,
} from "../services/platform.service";
import { syncConnection, syncUserConnections } from "../services/sync.service";
import { prisma } from "../db";
import { notFound } from "../utils/errors";
import { logAudit } from "../utils/audit";
import { connectionParamSchema, platformParamSchema } from "../validators";
import type { PlatformKey } from "../../../shared/types";

const router = Router();
const connectLimiter = rateLimiter({ windowMs: 15 * 60 * 1000, max: 30, keyPrefix: "connect" });

// ── OAuth callbacks (browser redirects, NO Bearer token) ────
// These MUST be registered before router.use(requireAuth) below —
// Google/Meta redirect the browser here with only ?code&state.

/** Google OAuth callback — shared by YouTube and AdSense. */
router.get(
  "/google/callback",
  asyncHandler(async (req, res) => {
    const code = req.query.code as string | undefined;
    const state = req.query.state as string | undefined;
    const error = req.query.error as string | undefined;
    if (error || !code || !state) {
      return res.redirect(`${config.appUrl}/platforms?oauth=failed`);
    }
    try {
      await completeOAuth(code, state);
      res.redirect(`${config.appUrl}/platforms?oauth=success`);
    } catch (err) {
      console.error("[oauth] google callback failed:", (err as Error).message);
      res.redirect(`${config.appUrl}/platforms?oauth=failed`);
    }
  })
);

/** Meta OAuth callback — shared by Facebook and Instagram. */
router.get(
  "/meta/callback",
  asyncHandler(async (req, res) => {
    const code = req.query.code as string | undefined;
    const state = req.query.state as string | undefined;
    const error = req.query.error as string | undefined;
    if (error || !code || !state) {
      return res.redirect(`${config.appUrl}/platforms?oauth=failed`);
    }
    try {
      await completeOAuth(code, state);
      res.redirect(`${config.appUrl}/platforms?oauth=success`);
    } catch (err) {
      console.error("[oauth] meta callback failed:", (err as Error).message);
      res.redirect(`${config.appUrl}/platforms?oauth=failed`);
    }
  })
);

// ── Authenticated endpoints ─────────────────────────────────

router.use(requireAuth);

/** Platform status overview for the current user. */
router.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await getPlatformStatus((req as AuthedRequest).user.id));
  })
);

/** Start OAuth for a platform → returns the authorization URL. */
router.post(
  "/:platform/connect",
  connectLimiter,
  validateParams(platformParamSchema),
  asyncHandler(async (req, res) => {
    const key = (req.params as { platform: PlatformKey }).platform;
    const url = await startOAuth((req as AuthedRequest).user.id, key);
    res.json({ url });
  })
);

/** Manually sync every ACTIVE connection for the user. */
router.post(
  "/sync",
  asyncHandler(async (req, res) => {
    const outcomes = await syncUserConnections((req as AuthedRequest).user.id);
    res.json({ outcomes });
  })
);

/** Sync one connection. */
router.post(
  "/:connectionId/sync",
  validateParams(connectionParamSchema),
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).user.id;
    const { connectionId } = req.params as { connectionId: string };
    const conn = await prisma.platformConnection.findUnique({ where: { id: connectionId } });
    if (!conn || conn.userId !== userId) throw notFound("Connection not found");
    res.json(await syncConnection(conn));
  })
);

/** Remove a connection (deletes its stored tokens). */
router.post(
  "/:connectionId/disconnect",
  validateParams(connectionParamSchema),
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).user.id;
    const { connectionId } = req.params as { connectionId: string };
    await disconnectConnection(userId, connectionId);
    void logAudit(userId, "platform.disconnect", { connectionId });
    res.json({ ok: true });
  })
);

export default router;
