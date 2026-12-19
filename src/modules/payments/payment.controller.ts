import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import * as svc from "./payment.service";
import Stripe from "stripe";
import { env } from "../../config/env";

export const initiate = catchAsync(async (req, res) => {
  const data = await svc.initiatePayment(req.user!.id, req.body);
  res.status(200).json({ success: true, message: "Payment initiated", data, url: (data as any)?.url, sessionId: (data as any)?.sessionId, orderId: (data as any)?.orderId || req.body?.orderId });
});

export const verify = catchAsync(async (req, res) =>
  sendResponse(res, 200, "Payment verified", await svc.verifyPayment(req.body))
);

export const verifyStripe = catchAsync(async (req, res) =>
  sendResponse(res, 200, "Stripe payment verified", await svc.verifyStripeCheckout(String(req.body.sessionId || "")))
);

export const verifyStripeGet = catchAsync(async (req, res) =>
  sendResponse(res, 200, "Stripe payment verified", await svc.verifyStripeCheckout(String(req.query.session_id || req.query.sessionId || "")))
);

export const adminList = catchAsync(async (_req, res) =>
  sendResponse(res, 200, "Payments fetched", await svc.adminListPayments())
);

export const webhook = async (req: any, res: any) => {
  const sig = req.headers["stripe-signature"] as string;
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) {
    console.error("Stripe webhook misconfigured: missing STRIPE_SECRET_KEY/STRIPE_WEBHOOK_SECRET");
    return res.status(500).json({ error: "Stripe webhook not configured" });
  }
  const stripe = new Stripe(env.STRIPE_SECRET_KEY);
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, env.STRIPE_WEBHOOK_SECRET);
  } catch (err: any) {
    console.error("Stripe webhook signature failed:", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }
  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      await svc.verifyStripeCheckout(session.id);
    }
    res.json({ received: true });
  } catch (err: any) {
    console.error("Stripe webhook processing error:", err.message);
    res.status(500).json({ error: err.message });
  }
};