import { Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { AuthenticatedRequest, AuthPayload } from "../types";

import prisma from "../config/database";

function verifyToken(token: string, secret: string): AuthPayload | null {
  try {
    return jwt.verify(token, secret, { algorithms: ["HS256"] }) as AuthPayload;
  } catch {
    return null;
  }
}

export async function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const JWT_SECRET = process.env.JWT_SECRET;
  if (!JWT_SECRET) {
    res.status(500).json({ error: "Server misconfiguration" });
    return;
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.split(" ")[1];
    const decoded = verifyToken(token, JWT_SECRET);
    if (decoded) {
      const user = await prisma.user.findUnique({ where: { id: decoded.userId }, select: { session_version: true } });
      if (user && decoded.sessionVersion === user.session_version) {
        req.user = decoded;
        next();
        return;
      }
    }
  }

  const cookieToken = req.cookies?.accessToken;
  if (cookieToken) {
    const decoded = verifyToken(cookieToken, JWT_SECRET);
    if (decoded) {
      const user = await prisma.user.findUnique({ where: { id: decoded.userId }, select: { session_version: true } });
      if (user && decoded.sessionVersion === user.session_version) {
        req.user = decoded;
        next();
        return;
      }
    }
  }

  res.status(401).json({ error: "Invalid, expired, or superseded session" });
}
