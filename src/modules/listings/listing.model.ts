import { Schema, model, models, Types } from "mongoose";

const listingSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, index: "text" },
    description: { type: String, required: true, index: "text" },
    price: { type: Number, required: true, min: 0 },
    condition: { type: String, enum: ["new", "like-new", "good", "fair", "used"], required: true },
    category: { type: Types.ObjectId, ref: "Category", required: true },
    seller: { type: Types.ObjectId, ref: "User", required: true },
    images: { type: [String], default: [] },
    location: { type: String, required: true },
    status: { type: String, enum: ["pending", "approved", "rejected", "sold"], default: "pending" },
    isFeatured: { type: Boolean, default: false },
    views: { type: Number, default: 0 },
    negotiable: { type: Boolean, default: false },
  },
  { timestamps: true }
);

listingSchema.index({ title: "text", description: "text" });

export const Listing = models.Listing || model("Listing", listingSchema);
