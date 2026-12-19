import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import * as svc from "./notification.service";

export const mine = catchAsync(async (req, res) => sendResponse(res, 200, "Notifications fetched", await svc.myNotifications(req.user!.id)));
export const markRead = catchAsync(async (req, res) => sendResponse(res, 200, "Notification updated", await svc.markRead(req.user!.id, String(req.params.id))));
