import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth, type AuthedRequest } from "../middleware/auth";
import { validateQuery } from "../middleware/validate";
import { availableDateRange, listRecords } from "../services/records.service";
import { recordsQuerySchema } from "../validators";

const router = Router();
router.use(requireAuth);

/** Searchable/filterable record history (snapshots + earnings). */
router.get(
  "/",
  validateQuery(recordsQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as {
      page?: number;
      pageSize?: number;
      platform?: string;
      from?: Date;
      to?: Date;
      search?: string;
    };
    res.json(
      await listRecords((req as AuthedRequest).user.id, {
        page: q.page,
        pageSize: q.pageSize,
        platform: q.platform as never,
        from: q.from,
        to: q.to,
        search: q.search,
      })
    );
  })
);

/** Earliest/latest date with data (for report pickers). */
router.get(
  "/date-range",
  asyncHandler(async (req, res) => {
    res.json(await availableDateRange((req as AuthedRequest).user.id));
  })
);

export default router;
