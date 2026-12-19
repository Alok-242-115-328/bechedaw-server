import { z } from "zod";

const imageSchema = z.string().refine((v) => /^https?:\/\/.+/i.test(v) || /^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(v), "Image must be a URL or base64 image");

export const createSellerApplicationSchema = z.object({
  body: z.object({
    shopName: z.string().min(2),
    phone: z.string().min(6),
    address: z.string().min(4),
    nidNumber: z.string().optional(),
    nidOrIdNumber: z.string().optional(),
    nidPhoto: imageSchema.optional().or(z.literal("")),
    reason: z.string().min(10),
  }),
});

export const reviewSellerApplicationSchema = z.object({
  body: z.object({
    status: z.enum(["approved", "rejected"]),
    adminNote: z.string().optional(),
  }),
});
