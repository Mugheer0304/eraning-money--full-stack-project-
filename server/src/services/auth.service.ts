import { prisma } from "../db";
import { config } from "../config";
import { hashPassword, verifyPassword } from "../utils/password";
import { hashToken, randomToken, signAccessToken, signRefreshToken, verifyRefreshToken } from "../utils/tokens";
import { conflict, unauthorized, badRequest } from "../utils/errors";
import { passwordResetEmail, sendMail, verificationEmail } from "./email.service";
import type { AuthTokensDTO, UserDTO } from "../../../shared/types";

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const RESET_TTL_MS = 60 * 60 * 1000; // 1h

export function toUserDTO(user: {
  id: string;
  email: string;
  name: string;
  role: string;
  emailVerifiedAt: Date | null;
  createdAt: Date;
}): UserDTO {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as UserDTO["role"],
    emailVerified: Boolean(user.emailVerifiedAt),
    createdAt: user.createdAt.toISOString(),
  };
}

export async function register(input: { email: string; name: string; password: string }): Promise<{ user: UserDTO }> {
  const email = input.email.toLowerCase().trim();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw conflict("An account with this email already exists");

  const user = await prisma.user.create({
    data: {
      email,
      name: input.name.trim(),
      passwordHash: await hashPassword(input.password),
    },
  });

  const token = randomToken();
  await prisma.emailVerificationToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + VERIFY_TTL_MS),
    },
  });

  const link = `${config.appUrl}/verify-email?token=${token}`;
  const mail = verificationEmail(link);
  await sendMail({ to: user.email, subject: mail.subject, html: mail.html });

  return { user: toUserDTO(user) };
}

export async function login(input: { email: string; password: string }): Promise<AuthTokensDTO> {
  const email = input.email.toLowerCase().trim();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
    throw unauthorized("Invalid email or password");
  }
  return issueTokenPair(user);
}

export async function issueTokenPair(user: { id: string; email: string; name: string; role: string; emailVerifiedAt: Date | null; createdAt: Date }): Promise<AuthTokensDTO> {
  const accessToken = signAccessToken(user.id);
  const refreshToken = signRefreshToken(user.id);
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + config.jwt.refreshExpiresInDays * 86_400_000),
    },
  });
  return { accessToken, refreshToken, user: toUserDTO(user) };
}

/** Rotating refresh: old token is revoked, a new pair is issued. */
export async function refreshTokens(rawRefreshToken: string): Promise<AuthTokensDTO> {
  const payload = verifyRefreshToken(rawRefreshToken);
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(rawRefreshToken) },
  });
  if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
    throw unauthorized("Refresh token is invalid or expired");
  }
  await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
  const user = await prisma.user.findUniqueOrThrow({ where: { id: payload.sub } });
  return issueTokenPair(user);
}

export async function logout(rawRefreshToken: string): Promise<void> {
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(rawRefreshToken) },
  });
  if (stored) await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
}

export async function verifyEmail(rawToken: string): Promise<void> {
  const record = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
  });
  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw badRequest("Verification link is invalid or has expired");
  }
  await prisma.$transaction([
    prisma.emailVerificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    prisma.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } }),
  ]);
}

export async function requestPasswordReset(email: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
  if (!user) return; // don't reveal whether the account exists
  const token = randomToken();
  await prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + RESET_TTL_MS),
    },
  });
  const link = `${config.appUrl}/reset-password?token=${token}`;
  const mail = passwordResetEmail(link);
  await sendMail({ to: user.email, subject: mail.subject, html: mail.html });
}

export async function resetPassword(rawToken: string, newPassword: string): Promise<void> {
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
  });
  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw badRequest("Reset link is invalid or has expired");
  }
  const now = new Date();
  await prisma.$transaction([
    prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: now } }),
    prisma.user.update({ where: { id: record.userId }, data: { passwordHash: await hashPassword(newPassword) } }),
    prisma.refreshToken.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: now } }),
  ]);
}

export async function updateProfile(
  userId: string,
  input: { name?: string; currentPassword?: string; newPassword?: string }
): Promise<UserDTO> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const data: { name?: string; passwordHash?: string } = {};

  if (input.name !== undefined && input.name.trim()) data.name = input.name.trim();

  if (input.newPassword) {
    if (!input.currentPassword || !(await verifyPassword(input.currentPassword, user.passwordHash))) {
      throw badRequest("Current password is incorrect");
    }
    if (input.newPassword.length < 8) throw badRequest("New password must be at least 8 characters");
    data.passwordHash = await hashPassword(input.newPassword);
  }

  const updated = await prisma.user.update({ where: { id: userId }, data });
  return toUserDTO(updated);
}
