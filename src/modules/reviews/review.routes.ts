import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT";
import { requireRole } from "../../middlewares/requireRole";
import { validateRequest } from "../../middlewares/validateRequest";
import * as c from "./review.controller";
import { createReviewSchema } from "./review.validation";

const router = Router();
router.post("/", verifyJWT, requireRole("buyer", "seller", "admin"), validateRequest(createReviewSchema), c.create);
router.get("/listing/:listingId", c.listForListing);
router.get("/seller/:sellerId", c.listForSeller);
router.get("/admin/all", verifyJWT, requireRole("admin"), c.adminList);
router.delete("/:id", verifyJWT, requireRole("admin"), c.adminDelete);
export default router;
