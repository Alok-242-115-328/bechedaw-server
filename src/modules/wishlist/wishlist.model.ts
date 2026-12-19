import { Schema, model, models, Types } from "mongoose";

const wishlistSchema = new Schema(
  {
    user: { type: Types.ObjectId, ref: "User", required: true },
    listing: { type: Types.ObjectId, ref: "Listing", required: true },
  },
  { timestamps: true }
);

wishlistSchema.index({ user: 1, listing: 1 }, { unique: true });

export const Wishlist = models.Wishlist || model("Wishlist", wishlistSchema);
