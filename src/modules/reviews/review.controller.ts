import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import * as svc from "./review.service";

export const create = catchAsync(async (req, res) => sendResponse(res, 201, "Review created", await svc.createReview(req.user!.id, req.body)));
export const listForListing = catchAsync(async (req, res) => sendResponse(res, 200, "Reviews fetched", await svc.listListingReviews(String(req.params.listingId))));
export const listForSeller = catchAsync(async (req, res) => sendResponse(res, 200, "Reviews fetched", await svc.listSellerReviews(String(req.params.sellerId))));
export const adminList = catchAsync(async (_req, res) => sendResponse(res, 200, "Reviews fetched", await svc.adminListReviews()));
export const adminDelete = catchAsync(async (req, res) => { await svc.adminDeleteReview(String(req.params.id)); sendResponse(res, 200, "Review deleted"); });
