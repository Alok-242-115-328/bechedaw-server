import crypto from "crypto";
import { Types } from "mongoose";
import { AppError } from "../../utils/AppError";
import { Order } from "./order.model";
import { Terminate } from "./terminate.model";
import { Payment } from "../payments/payment.model";
import { Listing } from "../listings/listing.model";
import { User } from "../users/user.model";
import { getAdminContact } from "../users/user.service";

const USER_FIELDS = "name email phone address avatar photo profileImage";
const LISTING_FIELDS = "title images price";

export async function createOrder(authId: string, payload: { listingId: string; shippingAddress: string; note?: string }) {
  const buyer = await User.findOne({ authId });
  if (!buyer) throw new AppError(404, "User not found");
  const listing = await Listing.findById(payload.listingId);
  if (!listing || listing.status !== "approved") throw new AppError(400, "Listing not available");
  if (String(listing.seller) === String(buyer._id)) throw new AppError(400, "Cannot buy your own listing");
  const order = await Order.create({
    buyer: buyer._id,
    seller: listing.seller,
    listing: listing._id,
    amount: listing.price, // server-side price
    shippingAddress: payload.shippingAddress,
    note: payload.note,
    status: "pending",
    paymentStatus: "unpaid",
  });
  return order;
}

function text(value: any) {
  return value === undefined || value === null ? "" : String(value);
}
function lower(value: any) { return text(value).toLowerCase(); }

function safeProfile(value: any) {
  const profile = value && typeof value === "object" ? value : {};
  const id = text(profile._id || profile.id);
  const avatar = text(profile.avatar || profile.photo || profile.profileImage);
  return {
    id,
    _id: id,
    name: text(profile.name),
    email: text(profile.email),
    phone: text(profile.phone),
    address: text(profile.address),
    avatar,
    photo: avatar,
    profilePhoto: avatar,
  };
}

function productInfo(value: any) {
  const listing = value && typeof value === "object" ? value : {};
  const images = Array.isArray(listing.images) ? listing.images : [];
  const thumbnail = text(images.find((image: any) => Boolean(text(image))) || listing.image || listing.photo || listing.thumbnail);
  const amount = Number(listing.price);
  return {
    _id: listing._id ? String(listing._id) : "",
    title: text(listing.title),
    thumbnail,
    photo: thumbnail,
    price: Number.isFinite(amount) ? amount : 0,
    amount: Number.isFinite(amount) ? amount : 0,
  };
}

function paymentLabel(value: any) {
  const status = text(value).toLowerCase();
  return ["paid", "success", "completed", "confirmed", "refunded"].includes(status) ? "paid" : "pending";
}

type FulfillmentStatus = "pending" | "confirmed" | "cancelled" | "shipped" | "delivered";

function fulfillmentStatus(value: any): FulfillmentStatus {
  const status = text(value).toLowerCase();
  if (status === "cancelled") return "cancelled";
  if (status === "shipped") return "shipped";
  if (status === "delivered" || status === "received") return "delivered";
  if (status === "confirmed" || status === "completed") return "confirmed";
  return "pending";
}

function shapeOrder(row: any, fallbackTransactionId = "", fallbackPaidAt: any = null, adminContact: any = null) {
  const raw = row?.toObject?.() ?? row ?? {};
  const buyer = safeProfile(raw.buyer);
  const seller = safeProfile(raw.seller);
  const listing = raw.listing && typeof raw.listing === "object" ? raw.listing : {};
  const product = productInfo(listing);
  const amount = Number(raw.amount ?? listing.price ?? 0);
  const totalAmount = Number.isFinite(amount) ? amount : 0;
  const paid = paymentLabel(raw.paymentStatus) === "paid";
  const transactionId = text(raw.transactionId || fallbackTransactionId);
  const paidAt = raw.paidAt || fallbackPaidAt || (paid ? raw.updatedAt || raw.createdAt : null);
  const refundedAmount = Math.max(0, Number(raw.refundedAmount || 0));
  const refundStatus = lower(raw.refundStatus) === "refunded" || lower(raw.status) === "refunded" ? "refunded" : lower(raw.refundStatus) || "none";
  const net = Math.max(0, totalAmount - refundedAmount);
  const status = lower(raw.status) === "refunded" ? "refunded" : fulfillmentStatus(raw.status);
  const cancelledBy = raw.cancelledBy ? text(raw.cancelledBy) : null;
  const refundMessage = raw.refundMessage ? text(raw.refundMessage) : (refundStatus === "refunded" ? "Admin sent the money to the buyer as a refund" : null);
  return {
    ...raw,
    buyer,
    buyerProfile: buyer,
    seller,
    sellerProfile: seller,
    listing: { ...listing, thumbnail: product.thumbnail, photo: product.photo, amount: product.amount },
    product,
    amount: totalAmount,
    totalAmount,
    currency: "BDT",
    status,
    rawStatus: text(raw.status) || "pending",
    paymentStatus: paid ? "paid" : "pending",
    rawPaymentStatus: text(raw.paymentStatus) || "pending",
    paidAmount: paid ? totalAmount : 0,
    netAmount: paid ? net : 0,
    refundedAmount,
    refundStatus,
    refundedAt: raw.refundedAt || null,
    refundMessage,
    cancelledAt: raw.cancelledAt || null,
    cancelledBy,
    paymentIntentId: raw.paymentIntentId || null,
    transactionId: paid ? transactionId : undefined,
    adminContact: (status === "cancelled" || status === "refunded" || cancelledBy || refundStatus === "refunded") ? adminContact : null,
    createdAt: raw.createdAt || raw.updatedAt || null,
    paidAt,
    shippedAt: raw.shippedAt || null,
    deliveredAt: raw.deliveredAt || null,
    updatedAt: raw.updatedAt || raw.createdAt || null,
  };
}

async function withReceipt(rows: any[], withPurchaseSummary = false) {
  const ids = rows.map((row: any) => row?._id).filter(Boolean);
  const [payments, adminContact] = await Promise.all([
    ids.length
      ? Payment.find({ order: { $in: ids }, status: { $in: ["paid", "success"] } }).select("order transactionId createdAt").lean()
      : [],
    getAdminContact(),
  ]);
  const byOrder = new Map(payments.map((payment: any) => [String(payment.order), { transactionId: text(payment.transactionId), paidAt: payment.createdAt || null }]));
  const shaped = rows.map((row: any) => {
    const payment = byOrder.get(String(row?._id));
    return shapeOrder(row, payment?.transactionId || "", payment?.paidAt || null, adminContact);
  });
  if (!withPurchaseSummary) return shaped;
  const totalCost = shaped.reduce((sum: number, row: any) => sum + Number(row.netAmount || 0), 0);
  const paidOrders = shaped.filter((row: any) => row.paymentStatus === "paid").length;
  const purchaseSummary = { totalCost, totalPurchases: shaped.length, purchaseCount: shaped.length, paidOrders, currency: "BDT" };
  return shaped.map((row: any) => ({ ...row, purchaseSummary }));
}

export async function myOrders(authId: string) {
  const user = await User.findOne({ authId });
  if (!user) throw new AppError(404, "User not found");
  const rows = await Order.find({ buyer: user._id }).populate("listing", LISTING_FIELDS).populate("seller", USER_FIELDS).sort({ createdAt: -1 }).lean();
  return withReceipt(rows, true);
}

export async function sellerOrders(authId: string) {
  const user = await User.findOne({ authId });
  if (!user) throw new AppError(404, "User not found");
  const rows = await Order.find({ seller: user._id }).populate("listing", LISTING_FIELDS).populate("buyer", USER_FIELDS).sort({ createdAt: -1 }).lean();
  return withReceipt(rows);
}

export async function getOrderById(authId: string, id: string, isAdmin = false) {
  const user = await User.findOne({ authId });
  const order = await Order.findById(id).populate("listing").populate("buyer", USER_FIELDS).populate("seller", USER_FIELDS);
  if (!order) throw new AppError(404, "Order not found");
  const uid = String(user?._id);
  const buyerId = text((order.buyer as any)?._id || order.buyer);
  const sellerId = text((order.seller as any)?._id || order.seller);
  if (!isAdmin && buyerId !== uid && sellerId !== uid) throw new AppError(403, "Forbidden");
  const [payment, adminContact]: any[] = await Promise.all([
    Payment.findOne({ order: order._id, status: { $in: ["paid", "success"] } }).select("transactionId createdAt").lean(),
    getAdminContact(),
  ]);
  return shapeOrder(order, text(payment?.transactionId), payment?.createdAt || null, adminContact);
}

export async function adminListOrders() {
  const rows = await Order.find().populate("listing", LISTING_FIELDS).populate("buyer", USER_FIELDS).populate("seller", USER_FIELDS).sort({ createdAt: -1 }).lean();
  return withReceipt(rows);
}

export async function updateOrderStatus(authId: string, id: string, status: string, role = "") {
  const user = await User.findOne({ authId });
  if (!user) throw new AppError(404, "User not found");
  const order = await Order.findById(id);
  if (!order) throw new AppError(404, "Order not found");
  const requested = text(status).toLowerCase();
  if (!["confirmed", "cancelled", "shipped", "delivered", "received"].includes(requested)) throw new AppError(400, "Invalid status transition");
  const current = fulfillmentStatus(order.status);
  const next = (requested === "received" ? "delivered" : requested) as FulfillmentStatus;
  const uid = String(user._id);
  const admin = text(role).toLowerCase() === "admin";
  const sellerOwner = String(order.seller) === uid;
  const buyerOwner = String(order.buyer) === uid;
  const paid = text(order.paymentStatus).toLowerCase() === "paid";

  if (requested === "cancelled") {
    if (current === "cancelled") throw new AppError(409, "Status is already cancelled");
    if (current === "delivered") throw new AppError(409, "Delivered orders cannot be cancelled");
    if (lower(order.status) === "refunded" || lower((order as any).refundStatus) === "refunded") throw new AppError(409, "Refunded orders cannot be cancelled");
    if (buyerOwner && !admin) {
      if (!paid) throw new AppError(400, "Only paid orders can be cancelled by buyer");
      (order as any).cancelledBy = "Buyer";
    } else if (sellerOwner || admin) {
      (order as any).cancelledBy = admin && !sellerOwner ? "User" : "Seller";
    } else {
      throw new AppError(403, "Forbidden");
    }
    order.status = "cancelled" as any;
    (order as any).cancelledAt = (order as any).cancelledAt || new Date();
    await order.save();
  } else {
    if (current === next) throw new AppError(409, `Status is already ${next}`);
    if (current === "pending") {
      if (next !== "confirmed") throw new AppError(409, "Pending orders can only be confirmed or cancelled");
      if (!admin && !sellerOwner) throw new AppError(403, "Forbidden");
    } else if (current === "cancelled") {
      if (next !== "confirmed") throw new AppError(409, "Cancelled orders can only be re-confirmed");
      if (!admin && !sellerOwner) throw new AppError(403, "Forbidden");
    } else if (current === "confirmed") {
      if (next !== "shipped") throw new AppError(409, "Confirmed orders can only be shipped");
      if (!admin && !sellerOwner) throw new AppError(403, "Forbidden");
    } else if (current === "shipped") {
      if (next !== "delivered") throw new AppError(409, "Shipped orders can only be delivered");
      if (!paid) throw new AppError(400, "Order must be paid before delivery");
      if (!admin && !buyerOwner) throw new AppError(403, "Forbidden");
    } else {
      throw new AppError(409, "Delivered orders are terminal");
    }
    order.status = requested === "received" ? "received" : (next as any);
    if (next === "shipped") (order as any).shippedAt = new Date();
    if (next === "delivered") (order as any).deliveredAt = new Date();
    await order.save();
  }
  const updated = await Order.findById(id).populate("listing", LISTING_FIELDS).populate("buyer", USER_FIELDS).populate("seller", USER_FIELDS).lean();
  if (!updated) return order;
  const [payment, adminContact]: any[] = await Promise.all([
    Payment.findOne({ order: order._id, status: { $in: ["paid", "success"] } }).select("transactionId createdAt").lean(),
    getAdminContact(),
  ]);
  return shapeOrder(updated, text(payment?.transactionId), payment?.createdAt || null, adminContact);
}

function normalizeAdminEmail(value: any) {
  return text(value).trim().toLowerCase();
}

function hashCode(value: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(value, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyCode(value: string, stored: string) {
  const [salt, expectedHex] = stored.split(":");
  if (salt && expectedHex && /^[0-9a-f]{128}$/i.test(expectedHex)) {
    const expected = Buffer.from(expectedHex, "hex");
    const actual = crypto.scryptSync(value, salt, expected.length);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  }
  const expected = Buffer.from(stored);
  const actual = Buffer.from(value);
  return expected.length > 0 && expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

export async function setTerminateCode(payload: { adminEmail?: string; terminateCode?: string }) {
  const adminEmail = normalizeAdminEmail(payload.adminEmail);
  const terminateCode = text(payload.terminateCode);
  if (!adminEmail || !terminateCode) throw new AppError(403, "adminEmail and terminateCode are required");
  const record: any = await Terminate.findOneAndUpdate(
    { adminEmail },
    { $set: { terminateCode: hashCode(terminateCode) }, $setOnInsert: { adminEmail } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  return { adminEmail, updatedAt: record?.updatedAt || new Date() };
}

export async function deleteAdminOrder(id: string) {
  if (!Types.ObjectId.isValid(id)) throw new AppError(400, "Invalid order id");
  const order = await Order.findByIdAndDelete(id);
  if (!order) throw new AppError(404, "Order not found");
  await Payment.deleteMany({ order: order._id });
  return { deleted: true, id: String(order._id) };
}

export async function terminateOrderHistory(payload: { adminEmail?: string; terminateCode?: string; authEmail?: string }) {
  const adminEmail = normalizeAdminEmail(payload.adminEmail);
  const authEmail = normalizeAdminEmail(payload.authEmail);
  const terminateCode = text(payload.terminateCode);
  if (!adminEmail || !terminateCode || adminEmail !== authEmail) throw new AppError(403, "Invalid terminate credentials");
  const record: any = await Terminate.findOne({ adminEmail }).lean();
  if (!record || !verifyCode(terminateCode, text(record.terminateCode))) throw new AppError(403, "Invalid terminate code");
  await Promise.all([Order.deleteMany({}), Payment.deleteMany({})]);
  return { deleted: true, message: "Our website order history fully deleted." };
}
