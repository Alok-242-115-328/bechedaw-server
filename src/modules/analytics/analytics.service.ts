import { Types } from "mongoose";
import { User } from "../users/user.model";
import { Listing } from "../listings/listing.model";
import { Order } from "../orders/order.model";
import { Payment } from "../payments/payment.model";
import { SellerApplication } from "../sellerApplications/sellerApplication.model";
import { Category } from "../categories/category.model";
import { AppError } from "../../utils/AppError";
export type AnalyticsRange = "hour" | "day" | "week" | "month";
const TZ = "+06:00";
const TZ_MS = 6 * 60 * 60 * 1000;

const paidPaymentMatch = { $expr: { $in: [{ $toLower: { $ifNull: ["$status", ""] } }, ["paid", "success", "completed", "confirmed"]] } };
const paidOrderMatch = { $expr: { $or: [
  { $in: [{ $toLower: { $ifNull: ["$paymentStatus", ""] } }, ["paid", "success", "completed", "confirmed"]] },
  { $in: [{ $toLower: { $ifNull: ["$status", ""] } }, ["paid", "completed", "confirmed"]] },
] } };
const activePaidOrderMatch = { $and: [paidOrderMatch, { $expr: { $not: [{ $in: [{ $toLower: { $ifNull: ["$status", ""] } }, ["cancelled", "refunded"]] }] } }, { $expr: { $ne: [{ $toLower: { $ifNull: ["$refundStatus", ""] } }, "refunded"] } }] };

function normalizeRange(range?: string): AnalyticsRange {
  const r = String(range || "month").toLowerCase();
  return r === "hour" || r === "day" || r === "week" ? r : "month";
}
function rangeConfig(range?: string) {
  const r = normalizeRange(range);
  const nowLocal = new Date(Date.now() + TZ_MS);
  if (r === "hour") {
    const end = new Date(Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), nowLocal.getUTCDate(), nowLocal.getUTCHours(), 0, 0, 0));
    const startLocal = new Date(end.getTime() - 23 * 3600000);
    return { r, start: new Date(startLocal.getTime() - TZ_MS), startLocal, bucket: "%Y-%m-%d %H:00", count: 24, stepMs: 3600000 };
  }
  if (r === "day") {
    const end = new Date(Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), nowLocal.getUTCDate(), 0, 0, 0, 0));
    const startLocal = new Date(end.getTime() - 29 * 86400000);
    return { r, start: new Date(startLocal.getTime() - TZ_MS), startLocal, bucket: "%Y-%m-%d", count: 30, stepMs: 86400000 };
  }
  if (r === "week") {
    const endDay = new Date(Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), nowLocal.getUTCDate(), 0, 0, 0, 0));
    const day = endDay.getUTCDay() || 7;
    endDay.setUTCDate(endDay.getUTCDate() - (day - 1)); // Monday
    const startLocal = new Date(endDay.getTime() - 11 * 604800000);
    return { r, start: new Date(startLocal.getTime() - TZ_MS), startLocal, bucket: "%G-W%V", count: 12, stepMs: 604800000 };
  }
  const startLocal = new Date(Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth() - 11, 1, 0, 0, 0, 0));
  return { r, start: new Date(startLocal.getTime() - TZ_MS), startLocal, bucket: "%Y-%m", count: 12, stepMs: 0 };
}
function pad(n: number) { return String(n).padStart(2, "0"); }
function isoWeekLabel(date: Date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${pad(week)}`;
}
function labelForLocal(date: Date, r: AnalyticsRange) {
  if (r === "hour") return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:00`;
  if (r === "day") return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  if (r === "week") return isoWeekLabel(date);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}
function zeroFill(r: AnalyticsRange, startLocal: Date, count: number, rows: any[], keys: string[]) {
  const map = new Map(rows.map((x: any) => [String(x.label), x]));
  const out: any[] = [];
  for (let i = 0; i < count; i++) {
    const d = r === "month"
      ? new Date(Date.UTC(startLocal.getUTCFullYear(), startLocal.getUTCMonth() + i, 1, 0, 0, 0, 0))
      : new Date(startLocal.getTime() + i * (r === "hour" ? 3600000 : r === "day" ? 86400000 : 604800000));
    const label = labelForLocal(d, r);
    const base: any = { label };
    for (const k of keys) base[k] = Number(map.get(label)?.[k] || 0);
    out.push(base);
  }
  const hasActivity = out.some((row) => keys.some((k) => Number(row[k] || 0) > 0));
  if (!hasActivity) return out;
  const first = out.findIndex((row) => keys.some((k) => Number(row[k] || 0) > 0));
  return first > 0 ? out.slice(first) : out;
}
function dateExpr() { return { $ifNull: ["$paidAt", "$createdAt"] }; }


export async function adminDashboard(range?: string) {
  const { r, start, startLocal, bucket, count } = rangeConfig(range);
  const [counts, ordersAgg, popularCategories, sellerAppTrends, revenueAgg, confirmedAgg] = await Promise.all([
    Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: "seller" }),
      Listing.countDocuments(),
      Order.countDocuments(),
      Payment.countDocuments({ $and: [paidPaymentMatch] }),
      Category.countDocuments(),
    ]),
    Order.aggregate([
      { $addFields: { __at: dateExpr() } },
      { $match: { $and: [{ __at: { $gte: start } }, activePaidOrderMatch] } },
      { $group: { _id: { $dateToString: { format: bucket, date: "$__at", timezone: TZ } }, orders: { $sum: 1 }, revenue: { $sum: { $ifNull: ["$amount", 0] } } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, label: "$_id", orders: 1, revenue: 1 } },
    ]),
    Listing.aggregate([
      { $match: { status: "approved" } },
      { $group: { _id: "$category", listings: { $sum: 1 }, views: { $sum: "$views" } } },
      { $lookup: { from: "categories", localField: "_id", foreignField: "_id", as: "category" } },
      { $unwind: { path: "$category", preserveNullAndEmptyArrays: false } },
      { $project: { _id: 0, category: "$category.name", listings: 1, views: 1 } },
      { $sort: { listings: -1 } },
      { $limit: 6 },
    ]),
    SellerApplication.aggregate([
      { $group: { _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" }, status: "$status" }, count: { $sum: 1 } } },
      { $sort: { "_id.y": 1, "_id.m": 1 } },
      { $project: { _id: 0, month: { $concat: [{ $toString: "$_id.y" }, "-", { $toString: "$_id.m" }] }, status: "$_id.status", count: 1 } },
    ]),
    Order.aggregate([
      { $match: { $and: [activePaidOrderMatch] } },
      { $group: { _id: null, totalRevenue: { $sum: { $ifNull: ["$amount", 0] } }, totalPayments: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $match: { $and: [activePaidOrderMatch] } },
      { $count: "count" },
    ]),
  ]);

  const [users, sellers, listings, orders, payments, categories] = counts;
  const series = zeroFill(r, startLocal, count, ordersAgg, ["orders", "revenue"]);
  const confirmedOrders = Number(confirmedAgg[0]?.count || 0);
  return {
    summary: { users, sellers, listings, orders, payments, confirmedOrders, categories, totalRevenue: Number(revenueAgg[0]?.totalRevenue || 0), currency: "BDT" },
    monthlyOrders: series,
    series,
    popularCategories: (popularCategories || []).map((c: any) => ({ ...c, category: c.category || "Unknown", listings: Number(c.listings || 0), views: Number(c.views || 0) })),
    sellerAppTrends: sellerAppTrends || [],
    range: r,
    period: r,
  };
}

export async function sellerDashboard(authId: string, range?: string) {
  const seller = await User.findOne({ authId });
  if (!seller) throw new AppError(404, "Seller not found");
  const sellerId = new Types.ObjectId(String(seller._id));
  const { r, start, startLocal, bucket, count } = rangeConfig(range);
  const [summaryAgg, salesAgg, topListings, revenueAgg, confirmedAgg] = await Promise.all([
    Listing.aggregate([
      { $match: { seller: sellerId } },
      { $group: { _id: "$status", count: { $sum: 1 }, views: { $sum: "$views" } } },
    ]),
    Order.aggregate([
      { $addFields: { __at: dateExpr() } },
      { $match: { $and: [{ seller: sellerId, __at: { $gte: start } }, activePaidOrderMatch] } },
      { $group: { _id: { $dateToString: { format: bucket, date: "$__at", timezone: TZ } }, orders: { $sum: 1 }, revenue: { $sum: { $ifNull: ["$amount", 0] } } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, label: "$_id", orders: 1, revenue: 1 } },
    ]),
    Listing.aggregate([
      { $match: { seller: sellerId } },
      { $sort: { views: -1, createdAt: -1 } },
      { $limit: 5 },
      { $project: { title: 1, price: 1, views: 1, status: 1 } },
    ]),
    Order.aggregate([
      { $match: { $and: [{ seller: sellerId }, activePaidOrderMatch] } },
      { $group: { _id: null, totalRevenue: { $sum: { $ifNull: ["$amount", 0] } }, totalPayments: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $match: { $and: [{ seller: sellerId }, activePaidOrderMatch] } },
      { $count: "count" },
    ]),
  ]);

  const statusMap = Object.fromEntries(summaryAgg.map((s: any) => [s._id, s.count]));
  const totalViews = summaryAgg.reduce((a: number, s: any) => a + (s.views || 0), 0);
  const series = zeroFill(r, startLocal, count, salesAgg, ["orders", "revenue"]).map((row: any) => ({ ...row, sales: row.orders }));
  const totalPayments = Number(revenueAgg[0]?.totalPayments || 0);
  return {
    summary: {
      totalListings: summaryAgg.reduce((a: number, s: any) => a + s.count, 0),
      approved: statusMap.approved || 0,
      pending: statusMap.pending || 0,
      rejected: statusMap.rejected || 0,
      sold: statusMap.sold || 0,
      totalViews,
      totalRevenue: Number(revenueAgg[0]?.totalRevenue || 0),
      currency: "BDT",
      totalPayments,
      payments: totalPayments,
      confirmedOrders: Number(confirmedAgg[0]?.count || 0),
    },
    monthlySales: series,
    series,
    topListings,
    range: r,
    period: r,
  };
}

export async function userDashboard(authId: string, range?: string) {
  const user = await User.findOne({ authId });
  if (!user) throw new AppError(404, "User not found");
  const userId = user._id;
  const { r, start, startLocal, bucket, count } = rangeConfig(range);
  const buyerPaidMatch = { $expr: { $in: [{ $toLower: { $ifNull: ["$paymentStatus", ""] } }, ["paid", "success", "completed", "confirmed"]] } };
  const [summary, paidSpendAgg, seriesAgg, recentOrders] = await Promise.all([
    Order.aggregate([
      { $match: { buyer: userId } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $match: { $and: [{ buyer: userId }, buyerPaidMatch] } },
      { $group: { _id: null, totalSpent: { $sum: { $max: [0, { $subtract: [{ $ifNull: ["$amount", 0] }, { $ifNull: ["$refundedAmount", 0] }] }] } }, paidOrders: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $addFields: { __at: dateExpr() } },
      { $match: { $and: [{ buyer: userId, __at: { $gte: start } }, paidOrderMatch] } },
      { $group: { _id: { $dateToString: { format: bucket, date: "$__at", timezone: TZ } }, orders: { $sum: 1 }, revenue: { $sum: { $ifNull: ["$amount", 0] } } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, label: "$_id", orders: 1, revenue: 1 } },
    ]),
    Order.aggregate([
      { $match: { buyer: userId } },
      { $sort: { createdAt: -1 } },
      { $limit: 5 },
      { $lookup: { from: "listings", localField: "listing", foreignField: "_id", as: "listing" } },
      { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
      { $project: { amount: 1, status: 1, paymentStatus: 1, createdAt: 1, "listing.title": 1, "listing.price": 1 } },
    ]),
  ]);
  const statusMap = Object.fromEntries(summary.map((s: any) => [s._id, s.count]));
  const series = zeroFill(r, startLocal, count, seriesAgg, ["orders", "revenue"]).map((row: any) => ({ ...row, spent: row.revenue }));
  return {
    summary: {
      totalOrders: summary.reduce((a: number, s: any) => a + s.count, 0),
      pending: statusMap.pending || 0,
      confirmed: statusMap.confirmed || 0,
      completed: statusMap.completed || 0,
      cancelled: statusMap.cancelled || 0,
      totalSpent: Number(paidSpendAgg[0]?.totalSpent || 0),
      currency: "BDT",
      paidOrders: Number(paidSpendAgg[0]?.paidOrders || 0),
    },
    monthlyOrders: series,
    series,
    recentOrders,
    range: r,
    period: r,
  };
}
