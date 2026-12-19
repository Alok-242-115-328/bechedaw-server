import { Schema, model, models, Types } from "mongoose";

const orderSchema = new Schema(
  {
    buyer: { type: Types.ObjectId, ref: "User", required: true },
    seller: { type: Types.ObjectId, ref: "User", required: true },
    listing: { type: Types.ObjectId, ref: "Listing", required: true },
    amount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["pending", "confirmed", "cancelled", "shipped", "delivered", "received", "completed"], default: "pending" },
    paymentStatus: { type: String, enum: ["unpaid", "paid", "failed", "refunded"], default: "unpaid" },
    transactionId: { type: String, unique: true, sparse: true },
    paidAt: Date,
    shippedAt: Date,
    deliveredAt: Date,
    shippingAddress: { type: String, required: true },
    note: String,
  },
  { timestamps: true }
);

export const Order = models.Order || model("Order", orderSchema);
