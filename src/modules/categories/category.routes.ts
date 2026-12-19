import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT";
import { requireRole } from "../../middlewares/requireRole";
import { validateRequest } from "../../middlewares/validateRequest";
import * as c from "./category.controller";
import { createCategorySchema, updateCategorySchema } from "./category.validation";

const router = Router();
router.get("/", c.list);
router.get("/admin/all", verifyJWT, requireRole("admin"), c.adminList);
router.post("/", verifyJWT, requireRole("admin"), validateRequest(createCategorySchema), c.create);
router.patch("/:id", verifyJWT, requireRole("admin"), validateRequest(updateCategorySchema), c.update);
router.delete("/:id", verifyJWT, requireRole("admin"), c.remove);
export default router;
