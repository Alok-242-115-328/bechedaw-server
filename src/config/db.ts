import mongoose from "mongoose";
import { env } from "./env";
import { User, BuyerProfile, SellerProfile, AdminProfile } from "../modules/users/user.model";

export async function connectDB() {
  await mongoose.connect(env.MONGODB_URI);
  // Keep role repositories in sync (separate collections) and enforce single-email identity.
  await Promise.all([User.syncIndexes(), BuyerProfile.syncIndexes(), SellerProfile.syncIndexes(), AdminProfile.syncIndexes()]);
  console.log("MongoDB connected");
}
