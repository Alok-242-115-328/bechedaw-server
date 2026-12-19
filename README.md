# Bechedaw Server

Express.js + TypeScript + MongoDB modular API for Bechedaw marketplace.

## Setup
1. `npm install`
2. Copy `.env.example` to `.env` and fill values.
3. `npm run dev`

## Key routes
- `POST /api/users/register` (wraps BetterAuth signup; enforces Buy/Sell role + sellerStatus)
- `ALL /api/auth/*` (BetterAuth)
- `GET /api/listings` (search/filter/sort/pagination)
- `POST /api/ai/chat` (Gemini-backed assistant with DB-only recommendations)
- `GET /api/analytics/admin|seller|user` (aggregation dashboards)

## Notes
- Payment verification is idempotent and server-side amount is used.
- Plug real Stripe/SSLCommerz signature verification in `src/modules/payments/payment.service.ts`.
