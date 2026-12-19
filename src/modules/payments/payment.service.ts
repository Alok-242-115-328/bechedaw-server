import crypto from "crypto";
import Stripe from "stripe";
import { AppError } from "../../utils/AppError";
import { env } from "../../config/env";
import { Payment } from "./payment.model";
import { Order } from "../orders/order.model";
import { User } from "../users/user.model";
import { Notification } from "../notifications/notification.model";

function getStripe() {
  if (!env.STRIPE_SECRET_KEY) {
    console.error("Stripe error: STRIPE_SECRET_KEY is missing");
    throw new AppError(500, "Stripe is not configured: missing STRIPE_SECRET_KEY");
  }
  return new Stripe(env.STRIPE_SECRET_KEY);
}

function makeTxId() {
  return `BCD-${Date.now()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

async function markPaid(payment: any, order: any, gatewayResponse?: any) {
  const paymentAlreadyPaid = payment.status === "paid" || payment.status === "success";
  if (!paymentAlreadyPaid) {
    payment.status = "paid";
    payment.gatewayResponse = gatewayResponse || payment.gatewayResponse;
    await payment.save();
  }
  let orderSynced = false;
  if (order.paymentStatus !== "paid" || !order.paidAt || String(order.transactionId || "") !== String(payment.transactionId || "")) {
    order.paymentStatus = "paid";
    order.paidAt = order.paidAt || new Date();
    order.transactionId = payment.transactionId;
    await order.save();
    orderSynced = true;
  }
  if (!paymentAlreadyPaid || orderSynced) {
    await Notification.create({ user: order.buyer, title: "Payment successful", message: `Order payment paid. Tx: ${payment.transactionId}`, type: "payment", link: "/dashboard/user" });
  }
  return { payment, order, alreadyVerified: paymentAlreadyPaid && !orderSynced };
}

async function createStripeCheckoutSession(order: any, buyer: any, transactionId: string, amount: number) {
  const stripe = getStripe();
  const amountMinor = Math.round(amount * 100);
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) throw new AppError(400, "Invalid order amount for Stripe");
  const frontend = new URL(env.FRONTEND_URL).origin;
  const success_url = `${frontend}/payment/success?session_id={CHECKOUT_SESSION_ID}&orderId=${encodeURIComponent(String(order._id))}`;
  const cancel_url = `${frontend}/payment/failed?orderId=${encodeURIComponent(String(order._id))}`;
  try {
    return await stripe.checkout.sessions.create({
      mode: "payment",
      client_reference_id: transactionId,
      customer_email: buyer.email || undefined,
      success_url,
      cancel_url,
      line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: amountMinor, product_data: { name: String(order.listing?.title || "Bechedaw Order") } } }],
      metadata: { orderId: String(order._id), userId: String(buyer._id), transactionId, amount: String(amount) },
  managed_payments: { enabled: false },   // ← এই লাইনটি যোগ করুন

    });
   

  } catch (err: any) {
    console.error("Stripe checkout.session.create failed:", { message: err?.message, type: err?.type, code: err?.code, raw: err?.raw?.message });
    throw new AppError(502, err?.raw?.message || err?.message || "Stripe checkout session creation failed");
  }
}

export async function initiatePayment(authId: string, payload: { orderId: string; method: "stripe" | "sslcommerz" }) {
  if (payload.method === "sslcommerz") return { status: "building", message: "SSLCommerz is under building", method: "sslcommerz" };
  if (payload.method !== "stripe") throw new AppError(400, "Only Stripe and SSLCommerz are supported");
  const buyer = await User.findOne({ authId });
  if (!buyer) throw new AppError(404, "User not found");
  const order = await Order.findById(payload.orderId).populate("listing", "title");
  if (!order) throw new AppError(404, "Order not found");
  if (String(order.buyer) !== String(buyer._id)) throw new AppError(403, "Forbidden");
  if (order.status === "cancelled") throw new AppError(400, "Cannot pay for a cancelled order");
  if (order.paymentStatus === "paid") throw new AppError(400, "Order already paid");

  const amount = Number(order.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new AppError(400, "Invalid order amount");

  const existing = await Payment.findOne({ order: order._id, status: { $in: ["initiated", "success", "paid"] } }).sort({ createdAt: -1 });
  if (existing && (existing.status === "success" || existing.status === "paid")) {
    return { payment: existing, alreadyVerified: true, url: (existing.gatewayResponse as any)?.checkoutUrl || null, sessionId: (existing.gatewayResponse as any)?.stripeSessionId || null, orderId: order._id };
  }
  const transactionId = existing?.transactionId || makeTxId();
  if (existing && Number(existing.amount) !== amount) { existing.amount = amount; existing.transactionId = transactionId; }

  const session = await createStripeCheckoutSession(order, buyer, transactionId, amount);
  if (!session.url) throw new AppError(502, "Stripe checkout URL unavailable");

  if (existing) {
    existing.method = "stripe";
    existing.gatewayResponse = { ...(existing.gatewayResponse || {}), stripeSessionId: session.id, checkoutUrl: session.url, verifiedAmount: amount };
    await existing.save();
    return { payment: existing, url: session.url, sessionId: session.id, orderId: order._id };
  }

  const payment = await Payment.create({
    order: order._id,
    buyer: order.buyer,
    seller: order.seller,
    amount,
    method: "stripe",
    status: "initiated",
    transactionId,
    gatewayResponse: { stripeSessionId: session.id, checkoutUrl: session.url, verifiedAmount: amount },
  });
  return { payment, url: session.url, sessionId: session.id, orderId: order._id };
}

export async function verifyStripeCheckout(sessionId: string) {
  if (!sessionId) throw new AppError(400, "Stripe session is required");
  const stripe = getStripe();
  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (err: any) {
    console.error("Stripe checkout.sessions.retrieve failed:", { sessionId, message: err?.message, code: err?.code, raw: err?.raw?.message });
    throw new AppError(502, err?.raw?.message || err?.message || "Stripe session retrieval failed");
  }
  if (session.mode !== "payment" || session.payment_status !== "paid") throw new AppError(400, "Payment is not completed yet");
  const transactionId = String(session.client_reference_id || session.metadata?.transactionId || session.id);
  let payment = await Payment.findOne({ transactionId });
  let order = payment ? await Order.findById(payment.order) : (session.metadata?.orderId ? await Order.findById(session.metadata.orderId) : null);
  if (!payment) {
    if (!order) throw new AppError(404, "Payment/order not found for verified Stripe session");
    const expected = Number(order.amount);
    if (!Number.isFinite(expected) || expected <= 0) throw new AppError(400, "Invalid order amount");
    payment = await Payment.findOneAndUpdate(
      { transactionId },
      { $setOnInsert: { order: order._id, buyer: order.buyer, seller: order.seller, amount: expected, method: "stripe", status: "initiated", transactionId, gatewayResponse: session } },
      { upsert: true, new: true }
    );
  }
  if (!order) order = await Order.findById(payment.order);
  if (!order) throw new AppError(404, "Order not found");
  const expected = Number(order.amount);
  if (!Number.isFinite(expected) || Number(payment.amount) !== expected) throw new AppError(400, "Payment amount mismatch");
  return markPaid(payment, order, session);
}

export async function verifyPayment(payload: { transactionId?: string; status?: "success" | "failed" | "paid"; gatewayResponse?: any; sessionId?: string }) {
  if (payload.sessionId) return verifyStripeCheckout(String(payload.sessionId));
  const transactionId = String(payload.transactionId || "");
  if (!transactionId) throw new AppError(400, "transactionId is required");
  const payment = await Payment.findOne({ transactionId });
  if (!payment) throw new AppError(404, "Payment not found");
  if (payment.status === "paid" || payment.status === "success") return { payment, alreadyVerified: true };
  const order = await Order.findById(payment.order);
  if (!order) throw new AppError(404, "Order not found");
  if (order.status === "cancelled") throw new AppError(400, "Cannot verify payment for cancelled order");

  // Signature verification hook for gateway/webhooks (Stripe/SSLCommerz). Keep enabled by configured secrets.
  if (payment.method === "sslcommerz") return { status: "building", message: "SSLCommerz is under building" };
  if (payload.status === "success" || payload.status === "paid") {
    const expected = Number(order.amount);
    if (!Number.isFinite(expected) || Number(payment.amount) !== expected) throw new AppError(400, "Payment amount mismatch");
    return markPaid(payment, order, payload.gatewayResponse);
  }

  payment.status = "failed";
  payment.gatewayResponse = payload.gatewayResponse || payment.gatewayResponse;
  await payment.save();
  order.paymentStatus = "failed";
  await order.save();
  await Notification.create({ user: order.buyer, title: "Payment failed", message: `Order payment failed. Tx: ${payment.transactionId}`, type: "payment", link: "/dashboard/user" });
  return { payment, order };
}

export async function adminListPayments() {
  return Payment.find().populate("buyer", "name email").populate("seller", "name email").populate("order", "amount status").sort({ createdAt: -1 });
}
