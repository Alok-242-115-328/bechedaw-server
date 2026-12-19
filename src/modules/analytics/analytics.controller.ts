import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import * as svc from "./analytics.service";

export const admin = catchAsync(async (req, res) => sendResponse(res, 200, "Admin dashboard fetched", await svc.adminDashboard(String(req.query.period || req.query.range || "month"))));
export const seller = catchAsync(async (req, res) => sendResponse(res, 200, "Seller dashboard fetched", await svc.sellerDashboard(req.user!.id, String(req.query.period || req.query.range || "month"))));
export const user = catchAsync(async (req, res) => sendResponse(res, 200, "User dashboard fetched", await svc.userDashboard(req.user!.id, String(req.query.period || req.query.range || "month"))));
