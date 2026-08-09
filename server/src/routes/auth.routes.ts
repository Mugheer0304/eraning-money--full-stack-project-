import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth, type AuthedRequest } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { rateLimiter } from "../middleware/rateLimit";
import {
  login,
  logout,
  refreshTokens,
  register,
  requestPasswordReset,
  resetPassword,
  updateProfile,
  verifyEmail,
} from "../services/auth.service";
import { logAudit } from "../utils/audit";
import {
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from "../validators";

const router = Router();

// Stricter limits on credential-bearing endpoints.
const authLimiter = rateLimiter({ windowMs: 15 * 60 * 1000, max: 50, keyPrefix: "auth" });
const passwordLimiter = rateLimiter({ windowMs: 60 * 60 * 1000, max: 10, keyPrefix: "pw" });

router.post(
  "/register",
  authLimiter,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const { user } = await register(req.body);
    res.status(201).json({ user });
  })
);

router.post(
  "/login",
  authLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const tokens = await login(req.body);
    void logAudit(tokens.user.id, "auth.login");
    res.json(tokens);
  })
);

router.post(
  "/refresh",
  authLimiter,
  validateBody(refreshSchema),
  asyncHandler(async (req, res) => {
    res.json(await refreshTokens(req.body.refreshToken));
  })
);

router.post(
  "/logout",
  validateBody(refreshSchema),
  asyncHandler(async (req, res) => {
    await logout(req.body.refreshToken);
    res.json({ ok: true });
  })
);

router.post(
  "/verify-email",
  authLimiter,
  validateBody(verifyEmailSchema),
  asyncHandler(async (req, res) => {
    await verifyEmail(req.body.token);
    res.json({ ok: true });
  })
);

router.post(
  "/forgot-password",
  passwordLimiter,
  validateBody(forgotPasswordSchema),
  asyncHandler(async (req, res) => {
    // Always 200 so we don't leak whether an account exists.
    await requestPasswordReset(req.body.email);
    res.json({ ok: true });
  })
);

router.post(
  "/reset-password",
  passwordLimiter,
  validateBody(resetPasswordSchema),
  asyncHandler(async (req, res) => {
    await resetPassword(req.body.token, req.body.password);
    res.json({ ok: true });
  })
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: (req as AuthedRequest).user });
  })
);

router.patch(
  "/me",
  requireAuth,
  validateBody(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json({ user: await updateProfile(user.id, req.body) });
  })
);

export default router;
