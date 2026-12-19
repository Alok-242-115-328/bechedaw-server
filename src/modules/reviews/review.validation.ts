import { z } from "zod";

export const createReviewSchema = z.object({
  body: z.object({
    listingId: z.string().min(1),
    orderId: z.string().min(1).optional(),
    rating: z.number().int().min(1).max(5),
    comment: z.string().min(2).max(1000),
  }),
});
