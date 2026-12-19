import { Schema, model, models, Types } from "mongoose";

const notificationSchema = new Schema(
  {
    user: { type: Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    type: { type: String, enum: ["system", "order", "listing", "seller", "payment"], default: "system" },
    isRead: { type: Boolean, default: false },
    link: String,
  },
  { timestamps: true }
);

export const Notification = models.Notification || model("Notification", notificationSchema);
