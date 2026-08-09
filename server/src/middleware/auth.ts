import type { NextFunction, Request, Response } from "express";
import type { Role } from "@prisma/client";
import { prisma } from "../db";
import { verifyAccessToken } from "../utils/tokens";
import { forbidden, unauthorized } from "../utils/errors";

export interface AuthedUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  emailVerifiedAt: Date | null;
}

export interface AuthedRequest extends Request {
  user: AuthedUser;
}

/** Validates `Authorization: Bearer <accessToken>` and loads the user. */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  // Express 4 does not forward rejected promises to the error handler,
  // so the async body is wrapped with an explicit catch.
  void (async () => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      throw unauthorized("Authentication required");
    }
    const payload = verifyAccessToken(header.slice(7));
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, name: true, role: true, emailVerifiedAt: true },
    });
    if (!user) throw unauthorized("Account no longer exists");
    (req as AuthedRequest).user = user;
    next();
  })().catch(next);
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  const user = (req as AuthedRequest).user;
  if (!user || user.role !== "ADMIN") throw forbidden("Admin access required");
  next();
}
