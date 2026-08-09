import http from "http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config";
import { connectRedis } from "./redis";
import { prisma } from "./db";
import { errorHandler, notFoundHandler } from "./middleware/error";
import { initSocket } from "./socket";
import { startCronJobs } from "./cron";
import { logAudit } from "./utils/audit";

import authRoutes from "./routes/auth.routes";
import platformRoutes from "./routes/platform.routes";
import metricsRoutes from "./routes/metrics.routes";
import earningsRoutes from "./routes/earnings.routes";
import recordsRoutes from "./routes/records.routes";
import reportsRoutes from "./routes/reports.routes";
import chatRoutes from "./routes/chat.routes";
import adminRoutes from "./routes/admin.routes";

/** Promotes the ADMIN_EMAIL user at startup (first-deploy bootstrap). */
async function bootstrapAdmin(): Promise<void> {
  if (!config.adminEmail) return;
  const email = config.adminEmail.toLowerCase().trim();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.warn(`[admin] ADMIN_EMAIL set, but no account exists for ${email} yet`);
    return;
  }
  if (user.role !== "ADMIN") {
    await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
    await logAudit(user.id, "admin.bootstrap");
    console.log(`[admin] promoted ${email} to ADMIN`);
  }
}

async function main(): Promise<void> {
  await connectRedis();
  await bootstrapAdmin();

  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: config.appUrl, credentials: true }));
  app.use(express.json({ limit: "100kb" }));

  // Health + version endpoint (unauthenticated, used by Docker healthcheck).
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "creator-dashboard-api", env: config.nodeEnv, time: new Date().toISOString() });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/platforms", platformRoutes);
  app.use("/api/metrics", metricsRoutes);
  app.use("/api/earnings", earningsRoutes);
  app.use("/api/records", recordsRoutes);
  app.use("/api/reports", reportsRoutes);
  app.use("/api/chat", chatRoutes);
  app.use("/api/admin", adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  const server = http.createServer(app);
  initSocket(server);
  startCronJobs();

  server.listen(config.serverPort, () => {
    console.log(`[server] API listening on :${config.serverPort} (${config.nodeEnv})`);
    console.log(`[server] app URL: ${config.appUrl}`);
    if (!config.platformGroupEnabled("google")) {
      console.warn("[config] Google OAuth not configured — YouTube/AdSense connections disabled");
    }
    if (!config.platformGroupEnabled("meta")) {
      console.warn("[config] Meta OAuth not configured — Facebook/Instagram connections disabled");
    }
  });

  const shutdown = async (signal: string) => {
    console.log(`[server] ${signal} received, shutting down…`);
    server.close();
    await prisma.$disconnect().catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  console.error("[server] fatal startup error:", err);
  process.exit(1);
});
