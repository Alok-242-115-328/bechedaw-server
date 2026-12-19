import { Router } from "express";
import { validateRequest } from "../../middlewares/validateRequest";
import { verifyJWT } from "../../middlewares/verifyJWT";
import { requireRole } from "../../middlewares/requireRole";
import * as c from "./user.controller";
import { registerSchema, updateProfileSchema, updatePhotoSchema, selectRoleSchema } from "./user.validation";

const router = Router();

router.post("/register", validateRequest(registerSchema), c.register); // wraps BetterAuth signup + role/sellerStatus (no admin)
router.get("/me", verifyJWT, c.me);
router.patch("/me", verifyJWT, validateRequest(updateProfileSchema), c.updateMe);
router.patch("/me/photo", verifyJWT, validateRequest(updatePhotoSchema), c.updateMyPhoto);
router.post("/me/select-role", verifyJWT, validateRequest(selectRoleSchema), c.selectRole);
router.patch("/me/select-role", verifyJWT, validateRequest(selectRoleSchema), c.selectRole);
router.post("/select-role", verifyJWT, validateRequest(selectRoleSchema), c.selectRole);
router.get("/", verifyJWT, requireRole("admin"), c.adminListUsers);
router.patch("/:id", verifyJWT, requireRole("admin"), c.adminUpdateUser); // admin-only; users edit self via /me

export default router;
