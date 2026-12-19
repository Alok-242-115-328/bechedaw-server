import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import * as svc from "./ai.service";
import { AppError } from "../../utils/AppError";

export const chat = catchAsync(async (req, res) => {
  const message = String(req.body?.message || "").trim();
  if (!message) throw new AppError(400, "Message is required");
  const data = await svc.chatAssistant(message);
  sendResponse(res, 200, "Assistant response", data);
});
