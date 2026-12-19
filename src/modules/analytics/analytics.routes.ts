import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT";
import { requireRole, requireApprovedSeller } from "../../middlewares/requireRole";
import * as c from "./analytics.controller";

const router = Router();
router.get("/admin", verifyJWT, requireRole("admin"), c.admin);
router.get("/seller", verifyJWT, requireRole("seller"), requireApprovedSeller, c.seller);
router.get("/user", verifyJWT, c.user);
export default router;
