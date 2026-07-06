import { Router, Response } from "express";
import { authenticateSuperAdmin, AuthRequest } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/errorHandler";
import * as controller from "../../modules/bookingcom/controllers/bookingSuperAdminController";

const router = Router();
router.use(authenticateSuperAdmin);

// Cross-tenant reviews/properties — registered before "/:id" to avoid route collision.
router.get("/reviews", asyncHandler(controller.listAllReviews));
router.get("/reviews/:id", asyncHandler(controller.getAnyReview));
router.get("/properties", asyncHandler(controller.listAllProperties));
router.post("/properties", asyncHandler(controller.createProperty));
router.put("/properties/:id", asyncHandler(controller.updateProperty));
router.delete("/properties/:id", asyncHandler(controller.deleteProperty));

router.get("/", asyncHandler(controller.listConnections));
router.get("/:id", asyncHandler(controller.getConnection));
router.get("/:id/logs", asyncHandler(controller.getLogs));
router.post("/:id/enable", asyncHandler((req: AuthRequest, res: Response) => controller.setEnabled(req, res, true)));
router.post("/:id/disable", asyncHandler((req: AuthRequest, res: Response) => controller.setEnabled(req, res, false)));
router.post("/:id/test-connection", asyncHandler(controller.testConnectionHandler));
router.post("/:id/force-sync", asyncHandler(controller.forceSync));
router.post("/:id/reset-credentials", asyncHandler(controller.resetCredentials));

export default router;
