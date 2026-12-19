import { Schema, model, models, Types } from "mongoose";

const sellerApplicationSchema = new Schema(
  {
    user: { type: Types.ObjectId, ref: "User", required: true, unique: true },
    shopName: { type: String, required: true },
    phone: { type: String, required: true },
    address: { type: String, required: true },
    nidNumber: String,
    nidOrIdNumber: String,
    nidPhoto: String,
    reason: { type: String, required: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    adminNote: String,
    reviewedBy: { type: Types.ObjectId, ref: "User" },
    reviewedAt: Date,
  },
  { timestamps: true }
);

export const SellerApplication =
  models.SellerApplication || model("SellerApplication", sellerApplicationSchema);
