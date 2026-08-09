import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth, type AuthedRequest } from "../middleware/auth";
import { validateQuery } from "../middleware/validate";
import { getEarningsSummary, listEarningRecords } from "../services/earnings.service";
import { earningsListQuerySchema, rangeQuerySchema } from "../validators";

const router = Router();
router.use(requireAuth);

/** Totals, per-platform breakdown and daily trend. */
router.get(
  "/summary",
  validateQuery(rangeQuerySchema),
  asyncHandler(async (req, res) => {
    const { rangeDays } = req.query as unknown as { rangeDays: number };
    res.json(await getEarningsSummary((req as AuthedRequest).user.id, rangeDays));
  })
);

/** Paginated, filterable earning records. */
router.get(
  "/",
  validateQuery(earningsListQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as {
      page?: number;
      pageSize?: number;
      platform?: string;
      from?: Date;
      to?: Date;
    };
    res.json(
      await listEarningRecords((req as AuthedRequest).user.id, {
        page: q.page,
        pageSize: q.pageSize,
        platform: q.platform as never,
        from: q.from,
        to: q.to,
      })
    );
  })
);

export default router;
