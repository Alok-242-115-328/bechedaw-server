import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import * as svc from "./category.service";

export const create = catchAsync(async (req, res) => sendResponse(res, 201, "Category created", await svc.createCategory(req.body)));
export const list = catchAsync(async (_req, res) => sendResponse(res, 200, "Categories fetched", await svc.listCategories()));
export const adminList = catchAsync(async (_req, res) => sendResponse(res, 200, "Categories fetched", await svc.adminListCategories()));
export const update = catchAsync(async (req, res) => sendResponse(res, 200, "Category updated", await svc.updateCategory(String(req.params.id), req.body)));
export const remove = catchAsync(async (req, res) => { await svc.deleteCategory(String(req.params.id)); sendResponse(res, 200, "Category deleted"); });
