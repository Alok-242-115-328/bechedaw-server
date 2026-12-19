import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT";
import * as c from "./notification.controller";

const router = Router();
router.get("/mine", verifyJWT, c.mine);
router.patch("/:id/read", verifyJWT, c.markRead);
export default router;
