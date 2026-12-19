import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../utils/AppError";

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    const errors = err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    const first = errors[0];
    const field = first?.path?.replace(/^body\./, "") || "";
    const message = first ? `${field ? `${field}: ` : ""}${first.message}` : "Validation error";
    return res.status(400).json({ success: false, message, errors });
  }
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ success: false, message: err.message });
  }
  const message = err instanceof Error ? err.message : "Internal server error";
  console.error(err);
  return res.status(500).json({ success: false, message });
}
