import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import * as svc from "./user.service";
import { AppError } from "../../utils/AppError";

export const register = catchAsync(async (req, res) => {
  const data = await svc.registerUser(req.body);
  sendResponse(res, 201, "Registered successfully", data);
});

export const me = catchAsync(async (req, res) => {
  const data = await svc.getMe(req.user!.id, req.user!.email);
  sendResponse(res, 200, "Profile fetched", data);
});

export const updateMe = catchAsync(async (req, res) => {
  const data = await svc.updateMe(req.user!.id, req.user!.email, req.body);
  sendResponse(res, 200, "Profile updated", data);
});

export const updateMyPhoto = catchAsync(async (req, res) => {
  const data = await svc.updateMyPhoto(req.user!.id, req.user!.email, req.body.photo);
  sendResponse(res, 200, "Photo updated", data);
});

export const adminListUsers = catchAsync(async (_req, res) => {
  const data = await svc.adminListUsers();
  sendResponse(res, 200, "Users fetched", data);
});

export const adminUpdateUser = catchAsync(async (req, res) => {
  const targetId = String(req.params.id);
  // owner-or-admin: admins can edit others; non-admin cannot reach due to route, but keep guard
  if (req.user!.role !== "admin") throw new AppError(403, "Forbidden");
  const data = await svc.adminUpdateUserRole(targetId, req.body);
  sendResponse(res, 200, "User updated", data);
});

export const selectRole = catchAsync(async (req, res) => {
  if (req.user?.roleSelected !== false) throw new AppError(409, "Role has already been selected");
  const role = req.body?.role === "seller" ? "seller" : "buyer";
  const data = await svc.selectMyRole(req.user!.id, req.user!.email, role);
  sendResponse(res, 200, "Role selected", data);
});
