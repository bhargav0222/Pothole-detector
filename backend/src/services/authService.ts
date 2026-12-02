import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt, { SignOptions } from "jsonwebtoken";
import prisma from "../config/database";
import logger from "../config/logger";
import { sendPasswordResetEmail } from "./emailService";
import { AuthPayload } from "../types";

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function hashResetToken(token: string): string {
  const secret = process.env.JWT_RESET_SECRET;
  if (!secret) throw new Error("JWT_RESET_SECRET is not configured");
  return crypto.createHash("sha256").update(`${token}.${secret}`).digest("hex");
}

function generateAccessToken(payload: AuthPayload): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not configured");
  const expiresIn = process.env.JWT_EXPIRES_IN || "1h";
  const opts: SignOptions = { expiresIn: expiresIn as any, algorithm: "HS256" };
  return jwt.sign(payload, secret, opts);
}

function generateRefreshToken(payload: AuthPayload): string {
  const secret = process.env.JWT_REFRESH_SECRET;
  if (!secret) throw new Error("JWT_REFRESH_SECRET is not configured");
  const expiresIn = process.env.JWT_REFRESH_EXPIRES_IN || "7d";
  const opts: SignOptions = { expiresIn: expiresIn as any, algorithm: "HS256" };
  return jwt.sign(payload, secret, opts);
}

export interface CitizenRegistration {
  name: string;
  email?: string;
  phone?: string;
  password: string;
  state?: string;
  district?: string;
  locality?: string;
}

export interface CitizenProfileUpdate {
  name?: string;
  email?: string | null;
  phone?: string;
  state?: string | null;
  district?: string | null;
  locality?: string | null;
}

function normalizePhone(phone?: string): string | undefined {
  if (!phone) return undefined;
  const digits = phone.replace(/\D/g, "");
  return digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
}

function publicUser(user: {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  state: string | null;
  district: string | null;
  locality: string | null;
  role: string;
  theme_preference: string;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    state: user.state,
    district: user.district,
    locality: user.locality,
    role: user.role,
    theme_preference: user.theme_preference,
  };
}

export async function registerUser(input: CitizenRegistration) {
  const email = input.email?.trim().toLowerCase() || undefined;
  const phone = normalizePhone(input.phone);
  if (!email && !phone) throw new Error("Mobile number or email is required");

  const existingEmail = email ? await prisma.user.findUnique({ where: { email } }) : null;
  const existingPhone = phone ? await prisma.user.findUnique({ where: { phone } }) : null;
  if (existingEmail || existingPhone) throw new Error("An account already exists with these details");

  const password_hash = await bcrypt.hash(input.password, 10);
  const user = await prisma.user.create({
    data: {
      name: input.name.trim(),
      email,
      phone,
      state: input.state?.trim() || undefined,
      district: input.district?.trim() || undefined,
      locality: input.locality?.trim() || undefined,
      password_hash,
    },
  });

  const sessionVersion = 1;
  const payload: AuthPayload = { userId: user.id, role: user.role, sessionVersion };
  const accessToken = generateAccessToken(payload);
  const refreshToken = generateRefreshToken(payload);

  await prisma.user.update({
    where: { id: user.id },
    data: { refresh_token: hashToken(refreshToken), session_version: sessionVersion },
  });

  return {
    user: publicUser(user),
    accessToken,
    refreshToken,
  };
}

export async function loginUser(identifier: string, password: string) {
  const cleanedIdentifier = identifier.trim();
  const isEmail = cleanedIdentifier.includes("@");
  const user = await prisma.user.findUnique({
    where: isEmail
      ? { email: cleanedIdentifier.toLowerCase() }
      : { phone: normalizePhone(cleanedIdentifier) },
  });
  if (!user) {
    throw new Error("Invalid mobile number or password");
  }

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    throw new Error("Invalid mobile number or password");
  }

  const sessionVersion = user.session_version + 1;
  const payload: AuthPayload = { userId: user.id, role: user.role, sessionVersion };
  const accessToken = generateAccessToken(payload);
  const refreshToken = generateRefreshToken(payload);

  await prisma.user.update({
    where: { id: user.id },
    data: { refresh_token: hashToken(refreshToken), session_version: sessionVersion },
  });

  return {
    user: publicUser(user),
    accessToken,
    refreshToken,
  };
}

export async function refreshAccessToken(token: string) {
  try {
    const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;
    if (!REFRESH_SECRET) throw new Error("JWT_REFRESH_SECRET is not configured");
    const decoded = jwt.verify(token, REFRESH_SECRET) as AuthPayload;
    const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
    if (!user || user.refresh_token !== hashToken(token)) {
      throw new Error("Invalid refresh token");
    }

    const payload: AuthPayload = { userId: user.id, role: user.role, sessionVersion: user.session_version };
    const accessToken = generateAccessToken(payload);
    const newRefreshToken = generateRefreshToken(payload);

    await prisma.user.update({
      where: { id: user.id },
      data: { refresh_token: hashToken(newRefreshToken) },
    });

    return { accessToken, refreshToken: newRefreshToken };
  } catch {
    throw new Error("Invalid or expired refresh token");
  }
}

export async function logoutUser(userId: string) {
  await prisma.user.update({
    where: { id: userId },
    data: { refresh_token: null, session_version: { increment: 1 } },
  });
}

export async function forgotPassword(email: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    return;
  }

  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashResetToken(token);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await prisma.$transaction([
    prisma.passwordResetToken.updateMany({
      where: { user_id: user.id, used_at: null },
      data: { used_at: new Date() },
    }),
    prisma.passwordResetToken.create({
      data: {
        user_id: user.id,
        token_hash: tokenHash,
        expires_at: expiresAt,
      },
    }),
  ]);

  const resetLink = `${process.env.FRONTEND_URL || "http://localhost:3000"}/reset-password?token=${token}`;

  logger.info({ email }, "Password reset link generated");
  await sendPasswordResetEmail(email, resetLink);
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  const tokenHash = hashResetToken(token);
  const resetToken = await prisma.passwordResetToken.findUnique({
    where: { token_hash: tokenHash },
  });

  if (!resetToken || resetToken.used_at || resetToken.expires_at <= new Date()) {
    throw new Error("Invalid or expired reset token");
  }

  const password_hash = await bcrypt.hash(newPassword, 10);
  await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({
      where: {
        id: resetToken.id,
        used_at: null,
        expires_at: { gt: new Date() },
      },
      data: { used_at: new Date() },
    });

    if (consumed.count !== 1) {
      throw new Error("Invalid or expired reset token");
    }

    await tx.user.update({
      where: { id: resetToken.user_id },
      data: { password_hash, refresh_token: null, session_version: { increment: 1 } },
    });
  });
}

export async function getCurrentUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error("User not found");

  return publicUser(user);
}

export async function updateCurrentUser(userId: string, input: CitizenProfileUpdate) {
  const email = input.email === null ? null : input.email?.trim().toLowerCase();
  const phone = normalizePhone(input.phone);

  if (email) {
    const owner = await prisma.user.findUnique({ where: { email } });
    if (owner && owner.id !== userId) throw new Error("Email is already used by another account");
  }
  if (phone) {
    const owner = await prisma.user.findUnique({ where: { phone } });
    if (owner && owner.id !== userId) throw new Error("Mobile number is already used by another account");
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.email !== undefined ? { email: email || null } : {}),
      ...(input.phone !== undefined ? { phone } : {}),
      ...(input.state !== undefined ? { state: input.state?.trim() || null } : {}),
      ...(input.district !== undefined ? { district: input.district?.trim() || null } : {}),
      ...(input.locality !== undefined ? { locality: input.locality?.trim() || null } : {}),
    },
  });
  return publicUser(user);
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !(await bcrypt.compare(currentPassword, user.password_hash))) {
    throw new Error("Current password is incorrect");
  }
  if (await bcrypt.compare(newPassword, user.password_hash)) {
    throw new Error("New password must be different");
  }
  await prisma.user.update({
    where: { id: userId },
    data: {
      password_hash: await bcrypt.hash(newPassword, 10),
      refresh_token: null,
      session_version: { increment: 1 },
    },
  });
}
