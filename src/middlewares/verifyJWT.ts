import { NextFunction, Request, Response } from "express";
import { auth } from "../config/auth";
import { AppError } from "../utils/AppError";
import { User } from "../modules/users/user.model";
import { ensureUserFromAuth } from "../modules/users/user.service";

declare global {
  namespace Express {
    interface Request {
      user?: { id: string; email: string; name?: string | null; role: "admin" | "buyer" | "seller"; sellerStatus?: string; roleSelected?: boolean; profileImage?: string | null; photo?: string | null };
    }
  }
}

export async function verifyJWT(req: Request, _res: Response, next: NextFunction) {
  try {
    const session = await auth.api.getSession({ headers: req.headers as any });
    if (!session?.user) throw new AppError(401, "Unauthorized");
    const u = session.user as any;
    // Source of truth for role/sellerStatus/blocking from our users collection; auto-provision social logins as buyer (never admin)
    let dbUser: any = await User.findOne({ $or: [{ authId: u.id }, { email: String(u.email).toLowerCase() }] }).lean();
    if (!dbUser) dbUser = await ensureUserFromAuth({ id: u.id, email: u.email, name: u.name, role: (u as any).role, sellerStatus: (u as any).sellerStatus, image: (u as any).image || (u as any).profileImage, profileImage: (u as any).profileImage });
    if (dbUser?.isBlocked) throw new AppError(403, "Account is blocked");
    const role = (dbUser?.role === "user" ? "buyer" : (dbUser?.role || "buyer")) as "admin" | "buyer" | "seller";
    req.user = {
      id: u.id,
      email: u.email,
      name: dbUser?.name || u.name,
      role,
      sellerStatus: dbUser?.sellerStatus || "none",
      roleSelected: dbUser?.roleSelected !== false,
      profileImage: dbUser?.profileImage || dbUser?.photo || dbUser?.avatar || null,
      photo: dbUser?.photo || dbUser?.avatar || dbUser?.profileImage || null,
    };
    next();
  } catch (e) {
    next(e instanceof AppError ? e : new AppError(401, "Invalid or missing token"));
  }
}
