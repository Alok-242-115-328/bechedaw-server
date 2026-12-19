import { AppError } from "../../utils/AppError";
import { SellerApplication } from "./sellerApplication.model";
import { User, BuyerProfile, SellerProfile } from "../users/user.model";
import { Notification } from "../notifications/notification.model";

function shapeApplication(app: any) {
  if (!app) return app;
  const data = app.toObject?.() ?? app;
  const user = data.user?.toObject?.() ?? data.user ?? {};
  return {
    ...data,
    user,
    name: user.name || "",
    email: user.email || "",
    role: user.role || "buyer",
    sellerStatus: user.sellerStatus || "none",
    photo: user.photo || user.avatar || "",
    nidNumber: data.nidNumber || data.nidOrIdNumber || "",
    nidPhoto: data.nidPhoto || "",
  };
}

export async function createApplication(authId: string, email: string, payload: any) {
  const user = await User.findOne({ $or: [{ authId }, { email: email.toLowerCase() }] });
  if (!user) throw new AppError(404, "User not found");
  const nidNumber = payload.nidNumber || payload.nidOrIdNumber || "";
  const app = await SellerApplication.findOneAndUpdate(
    { user: user._id },
    {
      ...payload,
      nidNumber,
      nidOrIdNumber: nidNumber,
      nidPhoto: payload.nidPhoto || "",
      user: user._id,
      status: "pending",
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  const updated = await User.findByIdAndUpdate(user._id, { role: "seller", sellerStatus: "pending" }, { new: true });
  await Promise.all([
    SellerProfile.findOneAndUpdate({ email: updated!.email }, updated!.toObject(), { upsert: true, new: true, setDefaultsOnInsert: true }),
    BuyerProfile.deleteOne({ email: updated!.email }),
  ]);
  return shapeApplication(app);
}

export async function myApplication(authId: string, email: string) {
  const user = await User.findOne({ $or: [{ authId }, { email: email.toLowerCase() }] });
  if (!user) throw new AppError(404, "User not found");
  return shapeApplication(await SellerApplication.findOne({ user: user._id }).populate("user", "name email role sellerStatus photo avatar"));
}

export async function listApplications() {
  const apps = await SellerApplication.find().populate("user", "name email role sellerStatus photo avatar").sort({ createdAt: -1 });
  return apps.map(shapeApplication);
}

export async function getApplication(id: string) {
  const app = await SellerApplication.findById(id).populate("user", "name email role sellerStatus photo avatar");
  if (!app) throw new AppError(404, "Application not found");
  return shapeApplication(app);
}

export async function applicationDetails(id: string) {
  const app = await SellerApplication.findById(id).populate("user", "name email role sellerStatus photo avatar");
  if (!app) throw new AppError(404, "Application not found");
  return shapeApplication(app);
}

export async function reviewApplication(id: string, reviewerAuthId: string, payload: { status: "approved" | "rejected"; adminNote?: string }) {
  const reviewer = await User.findOne({ authId: reviewerAuthId });
  const app = await SellerApplication.findByIdAndUpdate(
    id,
    { status: payload.status, adminNote: payload.adminNote, reviewedBy: reviewer?._id, reviewedAt: new Date() },
    { new: true }
  );
  if (!app) throw new AppError(404, "Application not found");
  const updated = await User.findByIdAndUpdate(app.user, { role: "seller", sellerStatus: payload.status }, { new: true });
  if (updated) {
    await Promise.all([
      SellerProfile.findOneAndUpdate({ email: updated.email }, updated.toObject(), { upsert: true, new: true, setDefaultsOnInsert: true }),
      BuyerProfile.deleteOne({ email: updated.email }),
    ]);
  }
  await Notification.create({
    user: app.user,
    title: `Seller application ${payload.status}`,
    message: payload.adminNote || `Your seller application was ${payload.status}.`,
    type: "seller",
    link: "/dashboard/seller",
  });
  return shapeApplication(await SellerApplication.findById(id).populate("user", "name email role sellerStatus photo avatar"));
}
