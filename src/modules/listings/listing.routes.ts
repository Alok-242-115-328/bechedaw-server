import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT";
import { requireRole, requireApprovedSeller } from "../../middlewares/requireRole";
import { validateRequest } from "../../middlewares/validateRequest";
import * as c from "./listing.controller";
import { createListingSchema, updateListingSchema } from "./listing.validation";

const router = Router();
router.get("/", c.listPublic);
router.get("/mine", verifyJWT, requireRole("seller", "admin"), requireApprovedSeller, c.mine);
router.get("/mine/:id", verifyJWT, requireRole("seller", "admin"), requireApprovedSeller, c.mineById);
router.get("/admin/all", verifyJWT, requireRole("admin"), c.adminList);
router.get("/:id", c.getById);
router.post("/", verifyJWT, requireRole("seller"), requireApprovedSeller, validateRequest(createListingSchema), c.create);
router.patch("/:id", verifyJWT, requireRole("seller"), requireApprovedSeller, validateRequest(updateListingSchema), c.update);
router.delete("/:id", verifyJWT, requireRole("seller", "admin"), requireApprovedSeller, c.remove);
router.patch("/:id/review", verifyJWT, requireRole("admin"), c.adminReview);
export default router;
