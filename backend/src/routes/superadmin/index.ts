import { Router } from "express";
import authRoutes         from "./auth";
import dashboardRoutes    from "./dashboard";
import tenantRoutes       from "./tenants";
import settingsRoutes     from "./settings";
import auditRoutes        from "./audit";
import placesRoutes       from "./places";
import adminsRoutes       from "./admins";
import bookingcomRoutes   from "./bookingcom";

const router = Router();

router.use("/auth",      authRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/tenants",   tenantRoutes);
router.use("/settings",  settingsRoutes);
router.use("/audit",     auditRoutes);
router.use("/places",    placesRoutes);
router.use("/admins",    adminsRoutes);
router.use("/bookingcom", bookingcomRoutes);

export default router;
