import { z } from "zod";

const imageSchema = z.string().min(1).refine((v) => /^https?:\/\/.+/i.test(v) || /^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(v), "Image must be a URL or base64 image");

export const createListingSchema = z.object({
  body: z.object({
    title: z.string().trim().min(3),
    description: z.string().trim().min(10),
    price: z.coerce.number().nonnegative().finite("Price must be a number"),
    condition: z.enum(["new", "like-new", "good", "fair", "used"]),
    category: z.string().trim().min(1),
    images: z.array(imageSchema).optional().default([]),
    image: imageSchema.optional().or(z.literal("")),
    location: z.string().trim().min(2),
    negotiable: z.coerce.boolean().optional(),
  }),
});
export const updateListingSchema = z.object({
  body: z.object({
    title: z.string().trim().min(3).optional(),
    description: z.string().trim().min(10).optional(),
    price: z.coerce.number().nonnegative().finite("Price must be a number").optional(),
    condition: z.enum(["new", "like-new", "good", "fair", "used"]).optional(),
    category: z.string().trim().min(1).optional(),
    images: z.array(imageSchema).optional(),
    image: imageSchema.optional().or(z.literal("")),
    location: z.string().trim().min(2).optional(),
    negotiable: z.coerce.boolean().optional(),
  }),
});
