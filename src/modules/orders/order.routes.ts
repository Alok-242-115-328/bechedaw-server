import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT";
import { requireRole, requireApprovedSeller } from "../../middlewares/requireRole";
import { validateRequest } from "../../middlewares/validateRequest";
import * as c from "./order.controller";
import { createOrderSchema, updateOrderStatusSchema } from "./order.validation";

const router = Router();
router.post("/", verifyJWT, requireRole("buyer", "seller", "admin"), validateRequest(createOrderSchema), c.create);
router.get("/mine", verifyJWT, c.mine);
router.get("/seller", verifyJWT, requireRole("seller", "admin"), requireApprovedSeller, c.sellerOrders);
router.get("/admin/all", verifyJWT, requireRole("admin"), c.adminList);
router.get("/:id", verifyJWT, c.getById);
router.patch("/:id/status", verifyJWT, requireRole("buyer", "seller", "admin"), (req: any, res: any, next: any) => req.user?.role === "seller" ? requireApprovedSeller(req, res, next) : next(), validateRequest(updateOrderStatusSchema), c.updateStatus);
export default router;
