import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./config/env";
import { auth } from "./config/auth";
import { toNodeHandler } from "better-auth/node";
import { errorHandler } from "./middlewares/errorHandler";
import { notFound } from "./middlewares/notFound";
import { verifyJWT } from "./middlewares/verifyJWT";
import { validateRequest } from "./middlewares/validateRequest";
import * as userController from "./modules/users/user.controller";
import { selectRoleSchema } from "./modules/users/user.validation";
import * as orderController from "./modules/orders/order.controller";
import { requireRole } from "./middlewares/requireRole";

import userRoutes from "./modules/users/user.routes";
import sellerApplicationRoutes from "./modules/sellerApplications/sellerApp.routes";
import categoryRoutes from "./modules/categories/category.routes";
import listingRoutes from "./modules/listings/listing.routes";
import orderRoutes from "./modules/orders/order.routes";
import paymentRoutes from "./modules/payments/payment.routes";
import reviewRoutes from "./modules/reviews/review.routes";
import analyticsRoutes from "./modules/analytics/analytics.routes";
import aiRoutes from "./modules/ai/ai.routes";
import notificationRoutes from "./modules/notifications/notification.routes";
import wishlistRoutes from "./modules/wishlist/wishlist.routes";

export const app = express();

const frontendUrl = env.FRONTEND_URL;
const frontendOrigin = new URL(frontendUrl).origin;
const allowedOrigins = Array.from(new Set(["http://localhost:3000", frontendUrl, frontendOrigin, ...env.CLIENT_URL.split(",").map((s) => s.trim()).filter(Boolean)]));
app.set("trust proxy", 1);
app.use(cors({ origin: (origin, cb) => (!origin || allowedOrigins.includes(origin) ? cb(null, true) : cb(null, false)), credentials: true }));
app.use(cookieParser());
app.use("/api/auth", express.json());
app.use("/api/auth", (req, _res, next) => {
  if (req.path === "/sign-in/social" || req.path === "/link-social") {
    const callbackURL = `${frontendOrigin}/auth/callback`;
    const errorCallbackURL = `${frontendOrigin}/login?oauth=error`;
    if (!req.query.callbackURL) (req.query as any).callbackURL = callbackURL;
    if (req.body && !req.body.callbackURL) req.body.callbackURL = callbackURL;
    if (req.body && !req.body.newUserCallbackURL) req.body.newUserCallbackURL = callbackURL;
    if (req.body && !req.body.errorCallbackURL) req.body.errorCallbackURL = errorCallbackURL;
  }
  next();
});
app.get("/api/auth/me", verifyJWT, userController.me);
app.post("/api/auth/select-role", verifyJWT, validateRequest(selectRoleSchema), userController.selectRole);
app.all("/api/auth/*", toNodeHandler(auth));
const jsonParser = express.json({ limit: "10mb" });
const urlParser = express.urlencoded({ extended: true, limit: "10mb" });
app.use((req, res, next) => (req.originalUrl === "/api/payments/webhook" ? next() : jsonParser(req, res, next)));
app.use((req, res, next) => (req.originalUrl === "/api/payments/webhook" ? next() : urlParser(req, res, next)));

app.get("/api/health", (_req, res) => res.json({ success: true, message: "Bechedaw API running" }));

app.use("/api/users", userRoutes);
app.use("/api/seller-applications", sellerApplicationRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/listings", listingRoutes);
app.post("/api/admin/orders/:id/refund", verifyJWT, requireRole("admin"), orderController.adminRefund);
app.delete("/api/admin/orders/:id", verifyJWT, requireRole("admin"), orderController.adminDelete);
app.post("/api/admin/orders/terminate", verifyJWT, requireRole("admin"), orderController.terminateOrders);
app.put("/api/admin/terminate-code", verifyJWT, requireRole("admin"), orderController.setTerminateCode);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/wishlist", wishlistRoutes);

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.redirect(`${frontendUrl}${req.originalUrl}`);
});

app.use(notFound);
app.use(errorHandler);
