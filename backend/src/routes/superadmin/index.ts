import { Router } from "express";
import authRoutes         from "./auth";
import dashboardRoutes    from "./dashboard";
import tenantRoutes       from "./tenants";
import settingsRoutes     from "./settings";
import auditRoutes        from "./audit";
import placesRoutes       from "./places";
import adminsRoutes       from "./admins";
import bookingcomRoutes   from "./bookingcom";
import expediaRoutes      from "./expedia";
import agodaRoutes        from "./agoda";
import airbnbRoutes       from "./airbnb";
import tripcomRoutes      from "./tripcom";
import hostelworldRoutes  from "./hostelworld";
import hotelbedsRoutes    from "./hotelbeds";
import travelokaRoutes    from "./traveloka";

const router = Router();

router.use("/auth",      authRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/tenants",   tenantRoutes);
router.use("/settings",  settingsRoutes);
router.use("/audit",     auditRoutes);
router.use("/places",    placesRoutes);
router.use("/admins",    adminsRoutes);
router.use("/bookingcom", bookingcomRoutes);
router.use("/expedia",   expediaRoutes);
router.use("/agoda",       agodaRoutes);
router.use("/airbnb",      airbnbRoutes);
router.use("/tripcom",     tripcomRoutes);
router.use("/hostelworld", hostelworldRoutes);
router.use("/hotelbeds",   hotelbedsRoutes);
router.use("/traveloka",   travelokaRoutes);

export default router;
