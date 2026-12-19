import { Router } from "express";
import * as c from "./ai.controller";

const router = Router();
router.post("/chat", c.chat);
export default router;
