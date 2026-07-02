import { Router, Response } from "express";
import { authenticate, requireTenant, requireRole, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { bookingHotelGuard } from "../modules/bookingcom/middleware/bookingHotelGuard";
import * as configController from "../modules/bookingcom/controllers/bookingConfigController";
import * as reviewController from "../modules/bookingcom/controllers/bookingReviewController";
import * as accessController from "../modules/bookingcom/controllers/bookingPropertyAccessController";

const router = Router();

router.use(authenticate);
router.use(requireTenant);

export const VIEW_ROLES = ["OWNER", "MANAGER", "RECEPTION", "ADMIN"];
export const REPLY_ROLES = ["OWNER", "MANAGER", "ADMIN"];
export const WRITE_ROLES = ["OWNER", "ADMIN"];

/**
 * @swagger
 * tags:
 *   name: Booking.com
 *   description: Booking.com Guest Review API integration (multi-tenant, per-hotel)
 */

/**
 * @swagger
 * /booking/hotels/{hotelId}/config:
 *   get:
 *     summary: Get a hotel's Booking.com configuration (credentials masked)
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: hotelId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Configuration (or null if unconfigured) }
 *   put:
 *     summary: Create or update a hotel's Booking.com machine-account configuration
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: hotelId
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [bookingHotelId]
 *             properties:
 *               bookingHotelId: { type: string }
 *               username: { type: string }
 *               password: { type: string }
 *               environment: { type: string, enum: [sandbox, production] }
 *               apiBaseUrl: { type: string }
 *               apiEnabled: { type: boolean }
 *               autoSyncEnabled: { type: boolean }
 *               reviewSyncEnabled: { type: boolean }
 *               replyEnabled: { type: boolean }
 *     responses:
 *       200: { description: Configuration saved }
 *       201: { description: Configuration created }
 */
router.get("/hotels/:hotelId/config", asyncHandler(bookingHotelGuard), requireRole(...VIEW_ROLES), asyncHandler(configController.getConfig));
router.put("/hotels/:hotelId/config", asyncHandler(bookingHotelGuard), requireRole(...WRITE_ROLES), asyncHandler(configController.saveConfig));

/**
 * @swagger
 * /booking/hotels/{hotelId}/test-connection:
 *   post:
 *     summary: Test the Booking.com machine-account credentials for a hotel
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: hotelId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Connection test result }
 */
router.post("/hotels/:hotelId/test-connection", asyncHandler(bookingHotelGuard), requireRole(...WRITE_ROLES), asyncHandler(configController.testConnectionHandler));
router.post("/hotels/:hotelId/enable", asyncHandler(bookingHotelGuard), requireRole(...WRITE_ROLES), asyncHandler((req: AuthRequest, res: Response) => configController.enableDisable(req, res, true)));
router.post("/hotels/:hotelId/disable", asyncHandler(bookingHotelGuard), requireRole(...WRITE_ROLES), asyncHandler((req: AuthRequest, res: Response) => configController.enableDisable(req, res, false)));

/**
 * @swagger
 * /booking/hotels/{hotelId}/score:
 *   get:
 *     summary: Get the cached Booking.com property score (from GET /review-api/properties/{Hotel_ID}/score)
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: hotelId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Cached property score (or null if never synced) }
 */
router.get("/hotels/:hotelId/score", asyncHandler(bookingHotelGuard), requireRole(...VIEW_ROLES), asyncHandler(reviewController.getPropertyScore));

/**
 * @swagger
 * /booking/hotels/{hotelId}/iframe:
 *   get:
 *     summary: Get the Booking.com official Review Widget iframe URL
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: hotelId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: "{ iframeUrl }" }
 */
router.get("/hotels/:hotelId/iframe", asyncHandler(bookingHotelGuard), requireRole(...VIEW_ROLES), asyncHandler(reviewController.getReviewIframe));

/**
 * @swagger
 * /booking/property-access:
 *   get:
 *     summary: List tenant users and their assigned property access (OWNER-only; OWNER users always have full access)
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: "{ users: [{id,name,email,role,assignedHotelIds}], properties: [{id,name}] }" }
 */
router.get("/property-access", requireRole("OWNER"), asyncHandler(accessController.listAccess));

/**
 * @swagger
 * /booking/property-access/{userId}:
 *   put:
 *     summary: Replace a tenant user's assigned properties (OWNER-only)
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               hotelIds: { type: array, items: { type: string } }
 *     responses:
 *       200: { description: Updated assignment }
 */
router.put("/property-access/:userId", requireRole("OWNER"), asyncHandler(accessController.setAccess));

/**
 * @swagger
 * /booking/dashboard:
 *   get:
 *     summary: Booking.com review dashboard stats for the current tenant
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: hotelId
 *         schema: { type: string }
 *     responses:
 *       200: { description: Dashboard stats }
 */
router.get("/dashboard", requireRole(...VIEW_ROLES), asyncHandler(reviewController.getDashboard));

/**
 * @swagger
 * /booking/reviews:
 *   get:
 *     summary: List Booking.com reviews for the current tenant (filtered, paginated)
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Paginated review list }
 */
router.get("/reviews", requireRole(...VIEW_ROLES), asyncHandler(reviewController.listReviews));

/**
 * @swagger
 * /booking/reviews/export:
 *   get:
 *     summary: Export Booking.com reviews (csv, xlsx, pdf)
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: format
 *         schema: { type: string, enum: [csv, xlsx, pdf] }
 *     responses:
 *       200: { description: File download }
 */
router.get("/reviews/export", requireRole(...WRITE_ROLES), asyncHandler(reviewController.exportReviews));

/**
 * @swagger
 * /booking/reviews/{id}:
 *   get:
 *     summary: Get a single review (with sync history / audit log)
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Review detail }
 *       404: { description: Not found }
 */
router.get("/reviews/:id", requireRole(...VIEW_ROLES), asyncHandler(reviewController.getReview));

/**
 * @swagger
 * /booking/reviews/{id}/reply:
 *   post:
 *     summary: Reply to a Booking.com review (validated, synced to Booking.com synchronously)
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [text]
 *             properties:
 *               text: { type: string, maxLength: 4000 }
 *     responses:
 *       201: { description: Reply posted to Booking.com }
 *       400: { description: Validation failed }
 *       409: { description: Duplicate or already-posted reply }
 *       502: { description: Booking.com rejected the reply }
 */
router.post("/reviews/:id/reply", requireRole(...REPLY_ROLES), asyncHandler(reviewController.replyToReview));

/**
 * @swagger
 * /booking/reviews/{id}/refresh:
 *   post:
 *     summary: Re-fetch a single review live from Booking.com (GET /review-api/properties/{Hotel_ID}/reviews/{Review_ID}) and update the local copy
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Refreshed review }
 */
router.post("/reviews/:id/refresh", requireRole(...VIEW_ROLES), asyncHandler(reviewController.refreshReview));

/**
 * @swagger
 * /booking/sync:
 *   post:
 *     summary: Trigger a manual Booking.com review sync (one hotel, or all enabled hotels)
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               hotelId: { type: string }
 *     responses:
 *       200: { description: Sync results per hotel }
 */
router.post("/sync", requireRole(...REPLY_ROLES), asyncHandler(reviewController.triggerSync));

/**
 * @swagger
 * /booking/sync-logs:
 *   get:
 *     summary: List Booking.com sync run history
 *     tags: [Booking.com]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: hotelId
 *         schema: { type: string }
 *     responses:
 *       200: { description: Sync log list }
 */
router.get("/sync-logs", requireRole(...VIEW_ROLES), asyncHandler(reviewController.getSyncLogs));

export default router;
