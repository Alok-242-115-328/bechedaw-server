import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import * as svc from "./sellerApp.service";

export const create = catchAsync(async (req, res) => {
  const data = await svc.createApplication(req.user!.id, req.user!.email, req.body);
  sendResponse(res, 201, "Seller application submitted", data);
});
export const mine = catchAsync(async (req, res) => {
  const data = await svc.myApplication(req.user!.id, req.user!.email);
  sendResponse(res, 200, "Application fetched", data);
});
export const list = catchAsync(async (_req, res) => {
  const data = await svc.listApplications();
  sendResponse(res, 200, "Applications fetched", data);
});
export const details = catchAsync(async (req, res) => {
  const data = await svc.applicationDetails(String(req.params.id));
  sendResponse(res, 200, "Application details fetched", data);
});
export const review = catchAsync(async (req, res) => {
  const data = await svc.reviewApplication(String(req.params.id), req.user!.id, req.body);
  sendResponse(res, 200, "Application reviewed", data);
});
