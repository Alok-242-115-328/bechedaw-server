# Bechedaw.com — Backend (`bechedaw-server`)

REST API and webhook service for **Bechedaw.com**, built with **Node.js**, **Express**, and **MongoDB / Mongoose**, powering authenticated role workflows, Stripe payment verification, state-machine order guards, and live bill/order payloads.

- **Connected Frontend:** https://bechedaw-client-ruby.vercel.app

## Core Responsibilities

- **Order State Machine & Guards:**
  - `pending` (`Waiting`) → `confirmed` or `cancelled`
  - `cancelled` → `confirmed` (re-confirmation supported)
  - `confirmed` → `shipped` only (rejects `confirmed` → `cancelled` with `400`/`409`)
  - `shipped` → `delivered` / `received` only (requires `paymentStatus === "paid"` and ownership validation; persists `deliveredAt`)
  - `delivered` / `received` → terminal (blocks regressions)
- **Live Order & Bill Payloads:** Returns fresh `status`, `paymentStatus`, `shippedAt`, and `deliveredAt` across Admin Orders, Seller Sales & Orders, Seller My Purchases, and Buyer My Orders (including Pay Details / Bill views).
- **Admin Contact Serialization:** Provides a shared `getAdminContact()` helper returning sanitized admin profile fields (`name`, `email`, `phone`, `address`, `avatar`) without exposing credentials or tokens.

## Payment & Webhook Architecture

- **Stripe Webhooks:** Verifies signatures, handles idempotent payment updates, and sets `paymentStatus: "paid"` before fulfillment transitions.
- **SSLCommerz:** Under development; excluded from active fulfillment guards.
- **COD:** Not required for this assignment flow.

## Local Setup

```bash
npm install
npm run dev
```

## API & Guard Checks

- Invalid status transitions return `400` or `409`.
- Unpaid orders cannot transition to `shipped` or `delivered` / `received`.
- Bill and order endpoints remain consistent across Admin, Seller, and Buyer views.