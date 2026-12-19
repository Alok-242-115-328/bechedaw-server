import { Schema, model, models, Types } from "mongoose";

const paymentSchema = new Schema(
  {
    order: { type: Types.ObjectId, ref: "Order", required: true },
    buyer: { type: Types.ObjectId, ref: "User", required: true },
    seller: { type: Types.ObjectId, ref: "User", required: true },
    amount: { type: Number, required: true, min: 0 },
    method: { type: String, enum: ["stripe", "sslcommerz"], required: true },
    status: { type: String, enum: ["initiated", "paid", "success", "failed"], default: "initiated" },
    transactionId: { type: String, required: true, unique: true },
    gatewayResponse: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

export const Payment = models.Payment || model("Payment", paymentSchema);
