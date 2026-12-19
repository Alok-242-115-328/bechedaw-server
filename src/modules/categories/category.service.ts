import { AppError } from "../../utils/AppError";
import { Category } from "./category.model";

const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export async function createCategory(payload: any) {
  return Category.create({ ...payload, slug: slugify(payload.name) });
}
const DEFAULT_CATEGORIES = [
  "Electronics", "Furniture", "Fashion", "Books", "Home & Garden",
  "Sports & Outdoors", "Vehicles", "Baby & Kids", "Music & Hobbies", "Others",
];

export async function listCategories() {
  let categories = await Category.find({ isActive: true }).sort({ name: 1 }).lean();
  if (!categories.length) {
    await Promise.all(DEFAULT_CATEGORIES.map((name) => Category.updateOne(
      { slug: slugify(name) },
      { $setOnInsert: { name, slug: slugify(name) }, $set: { isActive: true } },
      { upsert: true }
    )));
    categories = await Category.find({ isActive: true }).sort({ name: 1 }).lean();
  }
  return categories;
}
export async function adminListCategories() {
  return Category.find().sort({ createdAt: -1 });
}
export async function updateCategory(id: string, payload: any) {
  const update = { ...payload };
  if (payload.name) update.slug = slugify(payload.name);
  const cat = await Category.findByIdAndUpdate(id, update, { new: true });
  if (!cat) throw new AppError(404, "Category not found");
  return cat;
}
export async function deleteCategory(id: string) {
  const cat = await Category.findByIdAndDelete(id);
  if (!cat) throw new AppError(404, "Category not found");
  return cat;
}
