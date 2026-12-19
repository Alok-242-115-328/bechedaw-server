import { z } from "zod";

const passwordSchema = z
  .string()
  .min(6, "Password must be at least 6 characters")
  .regex(/[A-Z]/, "Password must include an uppercase letter")
  .regex(/[a-z]/, "Password must include a lowercase letter");

const photoSchema = z.string().min(1).refine((v) => /^https?:\/\/.+/i.test(v) || /^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(v), "Photo must be a URL or base64 image");

export const registerSchema = z.object({
  body: z.object({
    name: z.string().min(2),
    email: z.string().email(),
    password: passwordSchema,
    intent: z.enum(["buy", "sell"]).default("buy"),
    phone: z.string().optional(),
    address: z.string().optional(),
    avatar: photoSchema.optional(),
    photo: photoSchema.optional(),
  }),
});

export const updateProfileSchema = z.object({
  body: z.object({
    name: z.string().min(2).optional(),
    phone: z.string().optional(),
    address: z.string().optional(),
    avatar: photoSchema.optional(),
    photo: photoSchema.optional(),
    profileImage: photoSchema.optional(),
    bio: z.string().max(300).optional(),
  }),
});

export const updatePhotoSchema = z.object({
  body: z.object({
    photo: photoSchema,
  }),
});

export const selectRoleSchema = z.object({
  body: z.object({
    role: z.enum(["buyer", "seller"]),
  }),
});
