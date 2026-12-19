import { z } from "zod";

export const createOrderSchema = z.object({
  body: z.object({
    listingId: z.string().min(1),
    shippingAddress: z.string().min(5),
    note: z.string().optional(),
  }),
});
export const updateOrderStatusSchema = z.object({
  body: z.object({
    status: z.enum(["confirmed", "cancelled", "shipped", "delivered", "received"]),
  }),
});
