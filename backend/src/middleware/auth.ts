import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

const JWT_SECRET    = process.env.JWT_SECRET    || "eglobe_super_secret_key_2025";
const SA_JWT_SECRET = process.env.SA_JWT_SECRET || `${JWT_SECRET}_superadmin`;

// ── Interfaces ────────────────────────────────────────────────────────────────

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    name: string;
    role: string;
    businessId?: string;
  };
  superAdmin?: {
    id: string;
    email: string;
    name: string;
    isSuperAdmin: true;
  };
  businessId?: string;
}

// ── Regular User Auth ─────────────────────────────────────────────────────────

export const authenticate = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void => {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ success: false, error: "Authentication required" });
    return;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as {
      id: string; email: string; name: string; role: string; businessId?: string;
    };
    req.user = decoded;
    req.businessId = decoded.businessId;
    next();
  } catch (error) {
    handleJwtError(error, res);
  }
};

// ── Super Admin Auth ──────────────────────────────────────────────────────────

export const authenticateSuperAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void => {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ success: false, error: "Super Admin authentication required" });
    return;
  }

  try {
    const decoded = jwt.verify(token, SA_JWT_SECRET) as {
      id: string; email: string; name: string; isSuperAdmin: boolean;
    };

    if (!decoded.isSuperAdmin) {
      res.status(403).json({ success: false, error: "Access denied: Super Admin only" });
      return;
    }

    req.superAdmin = { ...decoded, isSuperAdmin: true };
    next();
  } catch (error) {
    handleJwtError(error, res);
  }
};

// ── Role Guard ────────────────────────────────────────────────────────────────

export const requireRole = (...roles: string[]) =>
  (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: "Unauthorized" });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        error: "Insufficient permissions",
        message: `Required role: ${roles.join(" or ")}`,
      });
      return;
    }
    next();
  };

// ── Tenant Guard (businessId must be present) ─────────────────────────────────

export const requireTenant = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void => {
  if (!req.businessId) {
    res.status(403).json({ success: false, error: "No tenant context — associate your account with a business first" });
    return;
  }
  next();
};

// ── Token Signing Helpers (exported for routes) ───────────────────────────────

export function signUserToken(payload: { id: string; email: string; name: string; role: string; businessId?: string }): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || "7d" } as any);
}

export function signSuperAdminToken(payload: { id: string; email: string; name: string }): string {
  return jwt.sign({ ...payload, isSuperAdmin: true }, SA_JWT_SECRET, { expiresIn: "12h" } as any);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  return header.split(" ")[1];
}

function handleJwtError(error: unknown, res: Response): void {
  if (error instanceof jwt.TokenExpiredError) {
    res.status(401).json({ success: false, error: "Token expired", message: "Please log in again" });
  } else {
    res.status(401).json({ success: false, error: "Invalid token", message: "Authentication failed" });
  }
}
