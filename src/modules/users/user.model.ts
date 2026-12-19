import { Schema, model, models } from "mongoose";

const userSchema = new Schema(
  {
    authId: { type: String, index: true }, // BetterAuth user id
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    role: { type: String, enum: ["admin", "buyer", "seller", "user"], default: "buyer" }, // "user" kept for legacy read-compat
    sellerStatus: { type: String, enum: ["pending", "approved", "rejected", "none"], default: "none" },
    phone: String,
    address: String,
    avatar: String,
    photo: String,
    profileImage: String,
    bio: String,
    isBlocked: { type: Boolean, default: false },
    roleSelected: { type: Boolean, default: true },
    authProvider: { type: String, enum: ["local", "google", "unknown"], default: "unknown" },
  },
  { timestamps: true }
);

// Clear logical "collections" per role while keeping one unique-email identity store.
export const BuyerProfile = models.BuyerProfile || model("BuyerProfile", userSchema, "buyers");
export const SellerProfile = models.SellerProfile || model("SellerProfile", userSchema, "sellers");
export const AdminProfile = models.AdminProfile || model("AdminProfile", userSchema, "admins");
export const User = models.User || model("User", userSchema); // legacy/shared identity (cross-role email uniqueness)
