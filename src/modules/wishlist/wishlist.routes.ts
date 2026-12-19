import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT";
import { requireRole } from "../../middlewares/requireRole";
import * as c from "./wishlist.controller";

const router = Router();
router.use(verifyJWT, requireRole("buyer", "seller", "admin"));
router.get("/", c.list);
router.post("/", c.add);
router.post("/:listingId", c.add);
router.delete("/:listingId", c.remove);
export default router;
