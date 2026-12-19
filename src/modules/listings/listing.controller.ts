import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import * as svc from "./listing.service";

export const create = catchAsync(async (req, res) => sendResponse(res, 201, "Listing created (pending approval)", await svc.createListing(req.user!.id, req.body)));
export const listPublic = catchAsync(async (req, res) => {
  const result = await svc.listPublicListings(req.query);
  sendResponse(res, 200, "Listings fetched", result.data, result.meta);
});
export const getById = catchAsync(async (req, res) => sendResponse(res, 200, "Listing fetched", await svc.getListingById(String(req.params.id))));
export const mine = catchAsync(async (req, res) => sendResponse(res, 200, "My listings fetched", await svc.getMyListings(req.user!.id)));
export const mineById = catchAsync(async (req, res) => sendResponse(res, 200, "Listing fetched", await svc.getMyListingById(req.user!.id, String(req.params.id), req.user!.role === "admin")));
export const update = catchAsync(async (req, res) => sendResponse(res, 200, "Listing updated", await svc.updateListing(req.user!.id, String(req.params.id), req.body)));
export const remove = catchAsync(async (req, res) => { await svc.deleteListing(req.user!.id, String(req.params.id), req.user!.role === "admin"); sendResponse(res, 200, "Listing deleted"); });
export const adminList = catchAsync(async (req, res) => sendResponse(res, 200, "Listings fetched", await svc.adminListListings(req.query.status as string)));
export const adminReview = catchAsync(async (req, res) => sendResponse(res, 200, "Listing reviewed", await svc.adminReviewListing(String(req.params.id), req.body.status)));
