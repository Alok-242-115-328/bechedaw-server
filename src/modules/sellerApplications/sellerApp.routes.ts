import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT";
import { requireRole } from "../../middlewares/requireRole";
import { validateRequest } from "../../middlewares/validateRequest";
import * as c from "./sellerApp.controller";
import { createSellerApplicationSchema, reviewSellerApplicationSchema } from "./sellerApp.validation";

const router = Router();
router.post("/", verifyJWT, validateRequest(createSellerApplicationSchema), c.create);
router.get("/me", verifyJWT, c.mine);
router.get("/", verifyJWT, requireRole("admin"), c.list);
router.get("/:id", verifyJWT, requireRole("admin"), c.details);
router.patch("/:id/review", verifyJWT, requireRole("admin"), validateRequest(reviewSellerApplicationSchema), c.review);
export default router;
