import { Types } from "mongoose";
import { AppError } from "../../utils/AppError";
import { User } from "../users/user.model";
import { Listing } from "../listings/listing.model";
import { shapeListings } from "../listings/listing.service";
import { Wishlist } from "./wishlist.model";

async function getCurrentUser(authId: string) {
  const user = await User.findOne({ authId });
  if (!user) throw new AppError(404, "User not found");
  return user;
}

export async function getWishlist(authId: string) {
  const user = await getCurrentUser(authId);
  const items = await Wishlist.find({ user: user._id })
    .populate("listing")
    .sort({ createdAt: -1 });
  const listings = items.map((item: any) => item.listing).filter(Boolean);
  return shapeListings(listings);
}

export async function addToWishlist(authId: string, listingId: string) {
  const user = await getCurrentUser(authId);
  const id = String(listingId || "").trim();
  if (!id || !Types.ObjectId.isValid(id)) throw new AppError(400, "listingId: Invalid listing id");
  const listing = await Listing.findById(id);
  if (!listing || listing.status !== "approved") throw new AppError(404, "Listing not found");
  await Wishlist.findOneAndUpdate({ user: user._id, listing: listing._id }, { $setOnInsert: { user: user._id, listing: listing._id } }, { upsert: true, new: true });
  const [shaped] = await shapeListings([listing]);
  return shaped;
}

export async function removeFromWishlist(authId: string, listingId: string) {
  const user = await getCurrentUser(authId);
  if (!Types.ObjectId.isValid(String(listingId))) throw new AppError(400, "listingId: Invalid listing id");
  const removed = await Wishlist.findOneAndDelete({ user: user._id, listing: listingId });
  if (!removed) throw new AppError(404, "Wishlist item not found");
  return removed;
}
