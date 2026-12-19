import { NextFunction, Request, Response } from "express";
import { AppError } from "../utils/AppError";

export const requireRole = (...roles: Array<"admin" | "buyer" | "seller">) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new AppError(401, "Unauthorized"));
    if (!roles.includes(req.user.role)) return next(new AppError(403, "Forbidden"));
    next();
  };

export const requireApprovedSeller = (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user) return next(new AppError(401, "Unauthorized"));
  if (req.user.role === "admin") return next();
  if (req.user.role !== "seller" || req.user.sellerStatus !== "approved") {
    return next(new AppError(403, "Seller account is not approved"));
  }
  next();
};
