import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth, type AuthedRequest } from "../middleware/auth";
import { validateQuery } from "../middleware/validate";
import { generateReport } from "../services/reports.service";
import { availableDateRange } from "../services/records.service";
import { reportQuerySchema } from "../validators";

const router = Router();
router.use(requireAuth);

/** Generate and stream a CSV or PDF report as an attachment. */
router.get(
  "/",
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as {
      format: "csv" | "pdf";
      scope: "metrics" | "earnings" | "all";
      platform?: string;
      from?: Date;
      to?: Date;
    };
    const report = await generateReport((req as AuthedRequest).user.id, {
      format: q.format,
      scope: q.scope,
      platform: q.platform as never,
      from: q.from,
      to: q.to,
    });
    res.setHeader("Content-Type", report.contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${report.filename}"`);
    res.send(report.content);
  })
);

/** Date range hints for the export form. */
router.get(
  "/date-range",
  asyncHandler(async (req, res) => {
    res.json(await availableDateRange((req as AuthedRequest).user.id));
  })
);

export default router;
