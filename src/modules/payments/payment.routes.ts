//import { Router } from "express";

import express from "express";
import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT";
import { requireRole } from "../../middlewares/requireRole";
import * as c from "./payment.controller";

const router = Router();
router.post("/init", verifyJWT, c.initiate);
router.post("/initiate", verifyJWT, c.initiate);
router.post("/verify-stripe", verifyJWT, c.verifyStripe);
router.get("/verify", c.verifyStripeGet);
router.post("/verify", c.verify); // gateway/webhook-friendly; add signature verification in service when keys are set
router.post("/webhook", express.raw({ type: "application/json" }), c.webhook);
router.get("/admin/all", verifyJWT, requireRole("admin"), c.adminList);
export default router;
