import { PrismaClient } from "@prisma/client";

/**
 * Singleton Prisma client. Reusing one instance avoids exhausting
 * the connection pool under load.
 */
export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});
