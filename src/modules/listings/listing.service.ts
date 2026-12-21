import { Types } from "mongoose";
import { AppError } from "../../utils/AppError";
import { Listing } from "./listing.model";
import { User } from "../users/user.model";
import { Category } from "../categories/category.model";
import { Review } from "../reviews/review.model";

export async function shapeListings(listings: any[]): Promise<any[]> {
  const rows = listings.map((listing) => listing?.toObject?.() ?? listing).filter(Boolean);
  const ids = rows.map((listing) => listing._id).filter(Boolean);
  const summaries = ids.length
    ? await Review.aggregate([
        { $match: { listing: { $in: ids } } },
        { $group: { _id: "$listing", averageRating: { $avg: "$rating" }, reviewCount: { $sum: 1 } } },
      ])
    : [];
  const byListing = new Map(summaries.map((item: any) => [String(item._id), item]));
  return rows.map((listing) => {
    const summary: any = byListing.get(String(listing._id));
    const price = Number(listing.price);
    return {
      ...listing,
      price: Number.isFinite(price) ? price : 0,
      currency: "BDT",
      averageRating: summary?.averageRating ? Math.round(Number(summary.averageRating) * 10) / 10 : 0,
      reviewCount: Number(summary?.reviewCount || 0),
    };
  });
}

export async function shapeListing(listing: any): Promise<any> {
  const [shaped] = listing ? await shapeListings([listing]) : [];
  return shaped ?? listing;
}

const FALLBACK_CATEGORIES = [
  { _id: "665f00000000000000000001", name: "Electronics", slug: "electronics" },
  { _id: "665f00000000000000000002", name: "Furniture", slug: "furniture" },
  { _id: "665f00000000000000000003", name: "Clothing", slug: "clothing" },
  { _id: "665f00000000000000000004", name: "Books", slug: "books" },
  { _id: "665f00000000000000000005", name: "Vehicles", slug: "vehicles" },
  { _id: "665f00000000000000000006", name: "Home & Garden", slug: "home-garden" },
  { _id: "665f00000000000000000007", name: "Sports & Outdoors", slug: "sports-outdoors" },
  { _id: "665f00000000000000000008", name: "Other", slug: "other" },
];

async function resolveCategory(input: string) {
  const raw = String(input || "").trim();
  if (!raw) throw new AppError(400, "category: Category is required");
  if (Types.ObjectId.isValid(raw)) {
    const cat = await Category.findById(raw);
    if (cat) return cat._id;
    const fallback = FALLBACK_CATEGORIES.find((c) => c._id === raw);
    if (fallback) {
      const created = await Category.findOneAndUpdate(
        { slug: fallback.slug },
        { name: fallback.name, slug: fallback.slug, isActive: true },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      return created._id;
    }
  }
  const bySlugOrName = await Category.findOne({
    $or: [{ slug: raw.toLowerCase() }, { name: new RegExp(`^${raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }],
  });
  if (bySlugOrName) return bySlugOrName._id;
  throw new AppError(400, "category: Invalid category");
}

function normalizeImages(payload: any) {
  const list = Array.isArray(payload.images) ? payload.images : [];
  const single = typeof payload.image === "string" ? payload.image : "";
  return [...list, single].map((v) => String(v || "").trim()).filter(Boolean);
}

function normalizePayload(payload: any) {
  const out: any = { ...payload };
  if (out.price !== undefined) out.price = Number(out.price);
  if (out.title !== undefined) out.title = String(out.title).trim();
  if (out.description !== undefined) out.description = String(out.description).trim();
  if (out.location !== undefined) out.location = String(out.location).trim();
  if (out.condition !== undefined) out.condition = String(out.condition).trim().toLowerCase();
  if (out.category !== undefined) out.category = String(out.category).trim();
  if (out.images !== undefined || out.image !== undefined) out.images = normalizeImages(out);
  delete out.image;
  delete out.seller;
  delete out.sellerId;
  delete out.status;
  return out;
}

export async function createListing(authId: string, payload: any) {
  const seller = await User.findOne({ authId });
  if (!seller) throw new AppError(404, "Seller not found");
  if (seller.role !== "seller" || seller.sellerStatus !== "approved") {
    throw new AppError(403, "Only approved sellers can create listings");
  }
  const data = normalizePayload(payload);
  data.category = await resolveCategory(data.category);
  if (!Number.isFinite(data.price)) throw new AppError(400, "price: Price must be a number");
  const listing = await Listing.create({ ...data, seller: seller._id, status: "pending" });
  return shapeListing(listing);
}

export async function listPublicListings(query: any) {
  const {
    search, category, categoryId, minPrice, maxPrice, condition, location,
    sort = "newest", page = "1", limit = "12",
  } = query;

  const filter: any = { status: "approved" };
  if (search) filter.$text = { $search: String(search) };
  const cat = categoryId || category;
  if (cat && Types.ObjectId.isValid(String(cat))) filter.category = new Types.ObjectId(String(cat));
  if (condition) filter.condition = String(condition);
  if (location) filter.location = { $regex: String(location), $options: "i" };
  if (minPrice || maxPrice) {
    filter.price = {};
    if (minPrice) filter.price.$gte = Number(minPrice);
    if (maxPrice) filter.price.$lte = Number(maxPrice);
  }

  const sortMap: Record<string, any> = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
    popular: { views: -1, createdAt: -1 },
    views: { views: -1, createdAt: -1 },
  };
  const sortStage = sortMap[String(sort)] || sortMap.newest;
  const pageNum = Math.max(1, Number(page));
  const limitNum = Math.max(1, Math.min(50, Number(limit)));
  const skip = (pageNum - 1) * limitNum;

  const [data, total] = await Promise.all([
    Listing.find(filter).populate("category", "name slug").populate("seller", "name").sort(sortStage).skip(skip).limit(limitNum),
    Listing.countDocuments(filter),
  ]);
  return { data: await shapeListings(data), meta: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) } };
}

export async function getListingById(id: string) {
  const listing = await Listing.findByIdAndUpdate(id, { $inc: { views: 1 } }, { new: true })
    .populate("category", "name slug").populate("seller", "name email avatar");
  if (!listing || listing.status !== "approved") throw new AppError(404, "Listing not found");
  return shapeListing(listing);
}

export async function getMyListings(authId: string) {
  const seller = await User.findOne({ authId });
  if (!seller) throw new AppError(404, "User not found");
  const listings = await Listing.find({ seller: seller._id }).populate("category", "name").sort({ createdAt: -1 });
  return shapeListings(listings);
}

export async function getMyListingById(authId: string, id: string, isAdmin = false) {
  const seller = await User.findOne({ authId });
  const filter: any = { _id: id };
  if (!isAdmin) filter.seller = seller?._id;
  const listing = await Listing.findOne(filter).populate("category", "name").populate("seller", "name email avatar");
  if (!listing) throw new AppError(404, "Listing not found or not owned by you");
  return shapeListing(listing);
}

export async function updateListing(authId: string, id: string, payload: any) {
  const seller = await User.findOne({ authId });
  if (!seller) throw new AppError(404, "User not found");
  const listing = await Listing.findOne({ _id: id, seller: seller._id });
  if (!listing) throw new AppError(404, "Listing not found or not owned by you");
  const data = normalizePayload(payload);
  if (data.category) data.category = await resolveCategory(data.category);
  if (data.price !== undefined && !Number.isFinite(data.price)) throw new AppError(400, "price: Price must be a number");
  const nextStatus = listing.status === "rejected" ? "pending" : listing.status;
  Object.assign(listing, data, { status: nextStatus });
  await listing.save();
  return shapeListing(listing);
}

export async function deleteListing(authId: string, id: string, isAdmin = false) {
  const seller = await User.findOne({ authId });
  const filter: any = { _id: id };
  if (!isAdmin) filter.seller = seller?._id;
  const listing = await Listing.findOneAndDelete(filter);
  if (!listing) throw new AppError(404, "Listing not found or not allowed");
  return listing;
}

export async function adminListListings(status?: string) {
  const filter: any = {};
  if (status) filter.status = status;
  const listings = await Listing.find(filter).populate("category", "name").populate("seller", "name email").sort({ createdAt: -1 });
  return shapeListings(listings);
}

export async function adminReviewListing(id: string, status: "approved" | "rejected") {
  const listing = await Listing.findByIdAndUpdate(id, { status }, { new: true });
  if (!listing) throw new AppError(404, "Listing not found");
  return shapeListing(listing);
}
