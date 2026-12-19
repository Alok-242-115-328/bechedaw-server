import { Response } from "express";

export function sendResponse<T>(
  res: Response,
  status: number,
  message: string,
  data?: T,
  meta?: unknown
) {
  return res.status(status).json({ success: status < 400, message, data, meta });
}
