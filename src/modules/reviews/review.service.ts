import { AppError } from "../../utils/AppError";
import { Review } from "./review.model";
import { Listing } from "../listings/listing.model";
import { User } from "../users/user.model";

export async function createReview(authId: string, payload: { listingId?: string; orderId?: string; rating: number; comment: string }) {
  const user = await User.findOne({ authId });
  if (!user) throw new AppError(404, "User not found");
  const listingId = String(payload.listingId || "");
  if (!listingId) throw new AppError(400, "Listing is required");
  const listing = await Listing.findById(listingId);
  if (!listing) throw new AppError(404, "Listing not found");
  const existing = await Review.findOne({ listing: listing._id, reviewer: user._id });
  if (existing) throw new AppError(409, "You already reviewed this listing");
  try {
    const review = await Review.create({
      listing: listing._id,
      seller: listing.seller,
      reviewer: user._id,
      rating: payload.rating,
      comment: payload.comment,
    });
    await review.populate("reviewer", "name photo avatar profileImage role");
    return review;
  } catch (error: any) {
    if (error?.code === 11000) throw new AppError(409, "You already reviewed this listing");
    throw error;
  }
}

export async function listListingReviews(listingId: string) {
  return Review.find({ listing: listingId }).populate("reviewer", "name photo avatar profileImage role").sort({ createdAt: -1 });
}

export async function listSellerReviews(sellerId: string) {
  return Review.find({ seller: sellerId }).populate("reviewer", "name photo avatar profileImage role").populate("listing", "title").sort({ createdAt: -1 });
}

export async function adminListReviews() {
  return Review.find().populate("reviewer", "name photo avatar profileImage role").populate("seller", "name").populate("listing", "title").sort({ createdAt: -1 });
}

export async function adminDeleteReview(id: string) {
  const r = await Review.findByIdAndDelete(id);
  if (!r) throw new AppError(404, "Review not found");
  return r;
}
