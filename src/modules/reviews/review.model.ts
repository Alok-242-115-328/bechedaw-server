import { Schema, model, models, Types } from "mongoose";

const reviewSchema = new Schema(
  {
    order: { type: Types.ObjectId, ref: "Order" },
    listing: { type: Types.ObjectId, ref: "Listing", required: true },
    seller: { type: Types.ObjectId, ref: "User", required: true },
    reviewer: { type: Types.ObjectId, ref: "User", required: true },
    rating: { type: Number, min: 1, max: 5, required: true },
    comment: { type: String, required: true },
  },
  { timestamps: true }
);

reviewSchema.index({ listing: 1, reviewer: 1 }, { unique: true });

export const Review = models.Review || model("Review", reviewSchema);
