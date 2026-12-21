import { auth } from "../../config/auth";
import { AppError } from "../../utils/AppError";
import { User, BuyerProfile, SellerProfile, AdminProfile } from "./user.model";
import { SellerApplication } from "../sellerApplications/sellerApplication.model";

type Role = "buyer" | "seller" | "admin";
const normalizeRole = (r?: string): Role => (r === "admin" ? "admin" : r === "seller" ? "seller" : "buyer");
const roleModel = (role: Role) => (role === "admin" ? AdminProfile : role === "seller" ? SellerProfile : BuyerProfile);

function contactValue(value: any) {
  const text = value === undefined || value === null ? "" : String(value).trim();
  return text || "Not provided";
}
export async function getAdminContact() {
  const admin: any = await User.findOne({ role: "admin", isBlocked: { $ne: true } }).select("name email phone address profileImage avatar photo image").sort({ createdAt: 1 }).lean();
  if (!admin) return null;
  const profilePhoto = admin.profileImage || admin.avatar || admin.image || admin.photo || null;
  return {
    name: contactValue(admin.name),
    email: contactValue(admin.email),
    phone: contactValue(admin.phone),
    address: contactValue(admin.address),
    avatar: profilePhoto,
    profilePhoto,
  };
}

async function syncRoleCollections(user: any) {
  const role = normalizeRole(user.role);
  const doc = { ...user.toObject?.() ?? user, role, photo: user.photo || user.avatar || undefined, avatar: user.avatar || user.photo || undefined };
  // keep canonical identity (unique email) + mirror into role collection; remove stale role mirrors for same email
  await Promise.all([
    User.findOneAndUpdate({ email: doc.email }, doc, { upsert: true, new: true, setDefaultsOnInsert: true }),
    roleModel(role).findOneAndUpdate({ email: doc.email }, doc, { upsert: true, new: true, setDefaultsOnInsert: true }),
    ...(["buyer", "seller", "admin"] as Role[]).filter((r) => r !== role).map((r) => roleModel(r).deleteOne({ email: doc.email })),
  ]);
  return User.findOne({ email: doc.email });
}

export function shapeUser(u: any) {
  if (!u) return u;
  const role = normalizeRole(u.role);
  const photo = u.photo || u.avatar || u.profileImage || null;
  const roleSelected = u.roleSelected !== false;
  return { ...(u.toObject?.() ?? u), role, sellerStatus: u.sellerStatus || "none", photo, profileImage: u.profileImage || photo || undefined, avatar: u.avatar || photo || undefined, roleSelected, needsRoleSelection: !roleSelected };
}

export async function registerUser(payload: {
  name: string; email: string; password: string; intent: "buy" | "sell"; phone?: string; address?: string; photo?: string; avatar?: string;
}) {
  // Never allow admin self-registration/first-login promotion. Only buy/sell intents.
  const role: Role = payload.intent === "sell" ? "seller" : "buyer";
  const sellerStatus = payload.intent === "sell" ? "pending" : "none";
  const existing = await User.findOne({ email: payload.email.toLowerCase() });
  if (existing) throw new AppError(409, "Email already exists");

  let result: any;
  try {
    result = await auth.api.signUpEmail({
      body: {
        name: payload.name,
        email: payload.email,
        password: payload.password,
        role,
        sellerStatus,
        roleSelected: true,
        profileImage: payload.photo || payload.avatar || "",
        phone: payload.phone,
        address: payload.address,
      } as any,
    });
  } catch (e: any) {
    const msg = String(e?.message || e?.body?.message || "");
    if (msg.toLowerCase().includes("already") || e?.statusCode === 409 || e?.status === 409) {
      throw new AppError(409, "Email already exists");
    }
    throw e;
  }

  const authUser = result?.user;
  if (!authUser) throw new AppError(400, "Registration failed");

  const photo = payload.photo || payload.avatar;
  const user = await User.findOneAndUpdate(
    { email: payload.email.toLowerCase() },
    {
      authId: authUser.id,
      name: payload.name,
      email: payload.email.toLowerCase(),
      role,
      sellerStatus,
      phone: payload.phone,
      address: payload.address,
      roleSelected: true,
      authProvider: "local",
      ...(photo ? { photo, avatar: photo, profileImage: photo } : {}),
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  const synced = await syncRoleCollections(user);

  if (role === "seller") {
    await SellerApplication.findOneAndUpdate(
      { user: user!._id },
      {
        user: user!._id,
        shopName: `${payload.name}'s Shop`,
        phone: payload.phone || "N/A",
        address: payload.address || "N/A",
        reason: "Registered via Sell intent",
        status: "pending",
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  return { user: shapeUser(synced), auth: { id: authUser.id, email: authUser.email } };
}

export async function getMe(authId: string, email: string) {
  const user = await User.findOne({ $or: [{ authId }, { email: email.toLowerCase() }] });
  if (!user) throw new AppError(404, "User profile not found");
  return shapeUser(user);
}

export async function updateMe(authId: string, email: string, data: any) {
  const safe: any = {};
  if (data.name !== undefined) safe.name = data.name;
  if (data.phone !== undefined) safe.phone = data.phone;
  if (data.address !== undefined) safe.address = data.address;
  if (data.bio !== undefined) safe.bio = data.bio;
  const photo = data.photo ?? data.avatar ?? data.profileImage;
  if (photo !== undefined) { safe.photo = photo; safe.avatar = photo; safe.profileImage = photo; }
  const user = await User.findOneAndUpdate(
    { $or: [{ authId }, { email: email.toLowerCase() }] },
    safe,
    { new: true }
  );
  if (!user) throw new AppError(404, "User profile not found");
  return shapeUser(await syncRoleCollections(user));
}

export async function updateMyPhoto(authId: string, email: string, photo: string) {
  return updateMe(authId, email, { photo });
}

export async function adminListUsers() {
  const users = await User.find().sort({ createdAt: -1 });
  return users.map(shapeUser);
}

export async function adminUpdateUserRole(id: string, payload: any) {
  const existing = await User.findById(id);
  if (!existing) throw new AppError(404, "User not found");
  const update: any = {};
  for (const key of ["name", "phone", "address"]) {
    if (payload[key] !== undefined) update[key] = payload[key];
  }
  const photo = payload.profileImage ?? payload.photo ?? payload.avatar;
  if (photo !== undefined) {
    update.profileImage = photo;
    update.photo = photo;
    update.avatar = photo;
  }
  if (payload.role !== undefined) update.role = normalizeRole(payload.role);
  if (payload.sellerStatus !== undefined) update.sellerStatus = payload.sellerStatus;
  if (payload.isBlocked !== undefined) update.isBlocked = payload.isBlocked;
  const nextRole = update.role ? normalizeRole(update.role) : normalizeRole(existing.role);
  // prevent accidental conflicting duplicate by email; role change moves mirror collection
  update.role = nextRole;
  if (nextRole === "seller" && !update.sellerStatus) update.sellerStatus = existing.sellerStatus === "none" ? "pending" : existing.sellerStatus;
  if (nextRole === "buyer") update.sellerStatus = "none";
  if (nextRole === "admin") update.sellerStatus = existing.sellerStatus || "none";
  const user = await User.findByIdAndUpdate(id, update, { new: true });
  return shapeUser(await syncRoleCollections(user));
}

export async function ensureUserFromAuth(authUser: { id: string; email: string; name?: string | null; role?: string; sellerStatus?: string; image?: string | null; profileImage?: string | null }) {
  const email = authUser.email.toLowerCase();
  const existing = await User.findOne({ $or: [{ authId: authUser.id }, { email }] });
  if (existing) {
    // Never auto-promote to admin. Only keep admin if already admin in DB.
    const safeRole = existing.role === "admin" ? "admin" : normalizeRole(existing.role || authUser.role);
    const patch: any = { authId: authUser.id, name: existing.name || authUser.name || email.split("@")[0], role: safeRole, authProvider: existing.authProvider && existing.authProvider !== "unknown" ? existing.authProvider : "google" };
    if (existing.roleSelected === undefined) patch.roleSelected = true; // legacy users never see popup
    const authPhoto = authUser.image || authUser.profileImage;
    if (!existing.photo && authPhoto) { patch.photo = authPhoto; patch.avatar = existing.avatar || authPhoto; patch.profileImage = existing.profileImage || authPhoto; }
    const merged = await User.findByIdAndUpdate(existing._id, patch, { new: true });
    return shapeUser(await syncRoleCollections(merged));
  }
  // First social login: create as buyer but require one-time role selection
  const role: Role = "buyer";
  const created = await User.create({
    authId: authUser.id,
    name: authUser.name || email.split("@")[0],
    email,
    role,
    sellerStatus: "none",
    roleSelected: false,
    authProvider: "google",
    photo: authUser.image || authUser.profileImage || undefined,
    avatar: authUser.image || authUser.profileImage || undefined,
    profileImage: authUser.image || authUser.profileImage || undefined,
  });
  return shapeUser(await syncRoleCollections(created));
}


export async function selectMyRole(authId: string, email: string, role: "buyer" | "seller") {
  const existing = await User.findOne({ $or: [{ authId }, { email: email.toLowerCase() }] });
  if (!existing) throw new AppError(404, "User profile not found");
  if (existing.role === "admin") throw new AppError(409, "Role selection is not available for admin accounts");
  if (existing.roleSelected !== false) throw new AppError(409, "Role has already been selected");
  const nextRole: Role = role === "seller" ? "seller" : "buyer";
  const update: any = { role: role === "seller" ? "seller" : "user", roleSelected: true, sellerStatus: nextRole === "seller" ? "pending" : "none" };
  const user = await User.findByIdAndUpdate(existing._id, update, { new: true });
  const synced = await syncRoleCollections(user);
  if (nextRole === "seller") {
    await SellerApplication.findOneAndUpdate(
      { user: existing._id },
      { $setOnInsert: { user: existing._id, shopName: `${(synced as any)?.name || "Seller"}'s Shop`, phone: (synced as any)?.phone || "N/A", address: (synced as any)?.address || "N/A", reason: "Selected seller role after Google sign-in", status: "pending" } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }
  const shaped: any = shapeUser(synced);
  return { ...shaped, role: role === "seller" ? "seller" : "user" };
}
