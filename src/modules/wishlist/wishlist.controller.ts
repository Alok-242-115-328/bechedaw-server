import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import * as svc from "./wishlist.service";

export const list = catchAsync(async (req, res) => sendResponse(res, 200, "Wishlist fetched", await svc.getWishlist(req.user!.id)));
export const add = catchAsync(async (req, res) => sendResponse(res, 201, "Added to wishlist", await svc.addToWishlist(req.user!.id, req.params.listingId || req.body.listingId)));
export const remove = catchAsync(async (req, res) => {
  await svc.removeFromWishlist(req.user!.id, String(req.params.listingId));
  sendResponse(res, 200, "Removed from wishlist");
});
