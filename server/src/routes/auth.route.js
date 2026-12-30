import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { getMe, login, logout } from "../controllers/auth.controller.js";

const router = Router();

router.post("/login", login);
router.get("/me", authenticate, getMe);
router.post("/logout", authenticate, logout);

export default router;
