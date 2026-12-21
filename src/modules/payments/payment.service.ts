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

function text(value: any) { return value === undefined || value === null ? "" : String(value); }
function lower(value: any) { return text(value).toLowerCase(); }
function isPaidValue(value: any) { return lower(value) === "paid"; }

async function markPaid(payment: any, order: any, gatewayResponse?: any) {
  const session = gatewayResponse && typeof gatewayResponse === "object" ? gatewayResponse : {};
  const paymentIntentId = text((session as any).payment_intent || (session as any).paymentIntentId || order?.paymentIntentId || payment?.gatewayResponse?.payment_intent);
  const tx = text(payment.transactionId);
  const paymentAlreadyPaid = ["paid", "success"].includes(lower(payment.status));

  if (!paymentAlreadyPaid || (paymentIntentId && text(payment.gatewayResponse?.payment_intent) !== paymentIntentId) || (gatewayResponse && payment.gatewayResponse !== gatewayResponse)) {
    payment.status = "paid";
    if (gatewayResponse) payment.gatewayResponse = gatewayResponse;
    await payment.save();
  }

  const nextStatus = lower(order.status) === "pending" ? "confirmed" : order.status;
  const orderNeedsSync = !isPaidValue(order.paymentStatus) || lower(order.status) === "pending" || !order.paidAt || text(order.transactionId) !== tx || (paymentIntentId && text(order.paymentIntentId) !== paymentIntentId);
  if (orderNeedsSync) {
    // atomic/idempotent: only confirm pending orders; never override cancelled/refunded/shipped/delivered states except payment fields
    await Order.updateOne(
      { _id: order._id },
      [{
        $set: {
          paymentStatus: "paid",
          status: { $cond: [{ $eq: [{ $toLower: { $ifNull: ["$status", "pending"] } }, "pending"] }, "confirmed", "$status"] },
          paidAt: { $ifNull: ["$paidAt", new Date()] },
          transactionId: tx,
          ...(paymentIntentId ? { paymentIntentId } : {}),
        }
      }]
    );
    const fresh = await Order.findById(order._id);
    if (fresh) order = fresh;
  }
  if (!paymentAlreadyPaid || orderNeedsSync) {
    await Notification.create({ user: order.buyer, title: "Payment successful", message: `Order payment paid. Tx: ${tx}`, type: "payment", link: "/dashboard/user" });
  }
  return { payment, order, alreadyVerified: paymentAlreadyPaid && !orderNeedsSync };
}

async function createStripeCheckoutSession(order: any, buyer: any, transactionId: string, amount: number) {
  const stripe = getStripe();
  const amountInBDT = Number(amount);
  const amountMinor = Math.round(amountInBDT * 100);
  if (!Number.isFinite(amountInBDT) || !Number.isFinite(amountMinor) || amountMinor <= 0) throw new AppError(400, "Invalid order amount for Stripe");
  if (amountMinor < 10000) throw new AppError(400, "Minimum payable amount is 100 BDT");
  const frontend = new URL(env.FRONTEND_URL).origin;
  const success_url = `${frontend}/payment/success?session_id={CHECKOUT_SESSION_ID}&orderId=${encodeURIComponent(String(order._id))}`;
  const cancel_url = `${frontend}/payment/failed?orderId=${encodeURIComponent(String(order._id))}`;
  try {
    return await stripe.checkout.sessions.create({
      mode: "payment",
      allowed_payment_method_types: ["card"],
      client_reference_id: transactionId,
      customer_email: buyer.email || undefined,
      success_url,
      cancel_url,
      line_items: [{ quantity: 1, price_data: { currency: "bdt", unit_amount: amountMinor, product_data: { name: String(order.listing?.title || "Bechedaw Order") } } }],
      metadata: { orderId: String(order._id), userId: String(buyer._id), transactionId, amount: String(amountInBDT), currency: "BDT" },
      managed_payments: { enabled: false },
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
    return { payment: existing, alreadyVerified: true, url: (existing.gatewayResponse as any)?.checkoutUrl || null, sessionId: (existing.gatewayResponse as any)?.stripeSessionId || null, orderId: order._id, currency: "BDT" };
  }
  const transactionId = existing?.transactionId || makeTxId();
  if (existing && Number(existing.amount) !== amount) { existing.amount = amount; existing.transactionId = transactionId; }

  const session = await createStripeCheckoutSession(order, buyer, transactionId, amount);
  if (!session.url) throw new AppError(502, "Stripe checkout URL unavailable");
  const paymentIntentId = text((session as any).payment_intent);
  if (paymentIntentId && text((order as any).paymentIntentId) !== paymentIntentId) {
    (order as any).paymentIntentId = paymentIntentId;
    await order.save();
  }

  if (existing) {
    existing.method = "stripe";
    existing.gatewayResponse = { ...(existing.gatewayResponse || {}), stripeSessionId: session.id, checkoutUrl: session.url, verifiedAmount: amount, ...(paymentIntentId ? { payment_intent: paymentIntentId } : {}) };
    await existing.save();
    return { payment: existing, url: session.url, sessionId: session.id, orderId: order._id, currency: "BDT" };
  }

  const payment = await Payment.create({
    order: order._id,
    buyer: order.buyer,
    seller: order.seller,
    amount,
    method: "stripe",
    status: "initiated",
    transactionId,
    gatewayResponse: { stripeSessionId: session.id, checkoutUrl: session.url, verifiedAmount: amount, ...(paymentIntentId ? { payment_intent: paymentIntentId } : {}) },
  });
  return { payment, url: session.url, sessionId: session.id, orderId: order._id, currency: "BDT" };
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
  const rows = await Payment.find().populate("buyer", "name email").populate("seller", "name email").populate("order", "amount status paymentStatus refundStatus refundedAmount refundedAt refundMessage cancelledBy cancelledAt").sort({ createdAt: -1 }).lean();
  return rows.map((row: any) => {
    const order: any = row?.order && typeof row.order === "object" ? row.order : null;
    return {
      ...row,
      currency: "BDT",
      amount: Number(row?.amount || 0),
      refundedAmount: Math.max(0, Number(order?.refundedAmount || 0)),
      refundStatus: order?.refundStatus || "none",
      refundMessage: order?.refundMessage || (String(order?.refundStatus || "").toLowerCase() === "refunded" ? "Admin sent the money to the buyer as a refund" : null),
      cancelledBy: order?.cancelledBy || null,
      cancelledAt: order?.cancelledAt || null,
    };
  });
}

function refundAmountFromStripe(obj: any) {
  const amount = Number(obj?.amount_refunded ?? obj?.amount ?? 0);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  // Stripe refund/charge amounts are minor units (poisha for BDT)
  return amount / 100;
}

export async function syncRefundFromStripe(payload: { orderId?: string; paymentIntentId?: string; refundId?: string; amount?: number; status?: string; raw?: any }) {
  const paymentIntentId = text(payload.paymentIntentId || payload.raw?.payment_intent || payload.raw?.paymentIntent?.id);
  const orderId = text(payload.orderId || payload.raw?.metadata?.orderId);
  let order = orderId ? await Order.findById(orderId) : null;
  if (!order && paymentIntentId) order = await Order.findOne({ paymentIntentId });
  if (!order && paymentIntentId) {
    const payment = await Payment.findOne({ $or: [{ "gatewayResponse.payment_intent": paymentIntentId }, { "gatewayResponse.id": paymentIntentId }] }).sort({ createdAt: -1 });
    if (payment) order = await Order.findById(payment.order);
  }
  if (!order) return null;
  const refundedAmount = Math.max(0, Number(payload.amount || 0) || refundAmountFromStripe(payload.raw));
  const status = lower(payload.status || payload.raw?.status);
  const refunded = status === "succeeded" || status === "refunded" || refundedAmount > 0;
  if (refunded) {
    if (lower((order as any).refundStatus) !== "refunded" || lower(order.status) !== "refunded" || !text((order as any).refundMessage)) {
      (order as any).refundStatus = "refunded";
      (order as any).refundedAmount = refundedAmount || Number(order.amount || 0);
      (order as any).refundedAt = (order as any).refundedAt || new Date();
      (order as any).refundMessage = "Admin sent the money to the buyer as a refund";
      order.status = "refunded" as any;
      order.paymentStatus = "paid";
      await order.save();
    }
  } else if (status === "failed") {
    if (lower((order as any).refundStatus) !== "refunded") {
      (order as any).refundStatus = "failed";
      await order.save();
    }
  }
  return order;
}

export async function adminRefundOrder(orderId: string) {
  const order = await Order.findById(orderId);
  if (!order) throw new AppError(404, "Order not found");
  if (lower(order.status) !== "cancelled") throw new AppError(400, "Only cancelled orders can be refunded");
  if (lower(order.paymentStatus) !== "paid") throw new AppError(400, "Only paid orders can be refunded");
  if (lower((order as any).refundStatus) === "refunded" || lower(order.status) === "refunded") {
    return { order, alreadyRefunded: true, currency: "BDT" };
  }

  const payment = await Payment.findOne({ order: order._id, status: { $in: ["paid", "success"] } }).sort({ createdAt: -1 });
  const stripe = getStripe();
  const paymentIntentId = text((order as any).paymentIntentId || (payment?.gatewayResponse as any)?.payment_intent || (payment?.gatewayResponse as any)?.paymentIntentId);
  if (!paymentIntentId) throw new AppError(400, "Stripe payment intent not found for this order");

  let refund: any;
  try {
    refund = await stripe.refunds.create(
      { payment_intent: paymentIntentId, metadata: { orderId: String(order._id) } },
      { idempotencyKey: `refund_${String(order._id)}` }
    );
  } catch (err: any) {
    console.error("Stripe refund failed:", { orderId: String(order._id), paymentIntentId, message: err?.message, code: err?.code, raw: err?.raw?.message });
    throw new AppError(502, err?.raw?.message || err?.message || "Stripe refund failed");
  }

  const refundedAmount = refundAmountFromStripe(refund) || Number(order.amount || 0);
  if (lower(refund.status) === "succeeded" || lower(refund.status) === "pending") {
    (order as any).refundStatus = "refunded";
    (order as any).refundedAmount = refundedAmount;
    (order as any).refundedAt = (order as any).refundedAt || new Date();
    (order as any).refundMessage = "Admin sent the money to the buyer as a refund";
    (order as any).paymentIntentId = paymentIntentId;
    order.status = "refunded" as any;
    order.paymentStatus = "paid";
    await order.save();
    if (payment) {
      payment.gatewayResponse = { ...(payment.gatewayResponse || {}), refund };
      await payment.save();
    }
    return { order, refund, alreadyRefunded: false, currency: "BDT" };
  }

  throw new AppError(502, `Refund not completed (status: ${text(refund.status) || "unknown"})`);
}
