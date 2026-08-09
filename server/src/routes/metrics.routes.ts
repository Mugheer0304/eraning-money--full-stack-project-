import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth, type AuthedRequest } from "../middleware/auth";
import { validateQuery } from "../middleware/validate";
import { getLatestMetrics, getOverview, getTrends } from "../services/metrics.service";
import { rangeQuerySchema, trendsQuerySchema } from "../validators";

const router = Router();
router.use(requireAuth);

/** Aggregated dashboard overview (rangeDays defaults to 30). */
router.get(
  "/overview",
  validateQuery(rangeQuerySchema),
  asyncHandler(async (req, res) => {
    const { rangeDays } = req.query as unknown as { rangeDays: number };
    res.json(await getOverview((req as AuthedRequest).user.id, rangeDays));
  })
);

/** Latest metric snapshot per connection. */
router.get(
  "/latest",
  asyncHandler(async (req, res) => {
    res.json(await getLatestMetrics((req as AuthedRequest).user.id));
  })
);

/** Earnings + snapshot trends for charts. */
router.get(
  "/trends",
  validateQuery(trendsQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as { rangeDays?: number; platform?: string };
    res.json(
      await getTrends((req as AuthedRequest).user.id, {
        rangeDays: q.rangeDays,
        platform: q.platform as never,
      })
    );
  })
);

export default router;
