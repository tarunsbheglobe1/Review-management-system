import axios, { AxiosError, AxiosInstance } from "axios";
import Cookies from "js-cookie";

const API_URL   = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";

// ── Regular tenant API instance ───────────────────────────────────────────────
const api: AxiosInstance = axios.create({
  baseURL: API_URL,
  headers: { "Content-Type": "application/json" },
  timeout: 30000,
});

api.interceptors.request.use(
  (config) => {
    const token = Cookies.get("auth_token");
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (error.response?.status === 401) {
      Cookies.remove("auth_token");
      if (typeof window !== "undefined" && !window.location.pathname.startsWith(`${BASE_PATH}/superadmin`)) {
        window.location.href = `${BASE_PATH}/login`;
      }
    }
    return Promise.reject(error);
  }
);

export default api;

// ── Super Admin API instance ──────────────────────────────────────────────────
const saApi: AxiosInstance = axios.create({
  baseURL: API_URL,
  headers: { "Content-Type": "application/json" },
  timeout: 30000,
});

saApi.interceptors.request.use(
  (config) => {
    const token = Cookies.get("sa_token");
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  },
  (error) => Promise.reject(error)
);

saApi.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (error.response?.status === 401) {
      Cookies.remove("sa_token");
      if (typeof window !== "undefined") window.location.href = `${BASE_PATH}/superadmin/login`;
    }
    return Promise.reject(error);
  }
);

// Super Admin API
export const superAdminApi = {
  // Auth
  login:          (email: string, password: string) => saApi.post("/superadmin/auth/login", { email, password }),
  me:             () => saApi.get("/superadmin/auth/me"),
  logout:         () => saApi.post("/superadmin/auth/logout"),
  changePassword: (currentPassword: string, newPassword: string) => saApi.post("/superadmin/auth/change-password", { currentPassword, newPassword }),

  // Dashboard
  getDashboard:   (params?: { range?: string }) => saApi.get("/superadmin/dashboard", { params }),
  getActivity:    () => saApi.get("/superadmin/dashboard/activity"),
  getSystemHealth:() => saApi.get("/superadmin/dashboard/system-health"),

  // Tenants
  getTenants:     (params?: Record<string, unknown>) => saApi.get("/superadmin/tenants", { params }),
  getTenant:      (id: string) => saApi.get(`/superadmin/tenants/${id}`),
  createTenant:   (data: Record<string, unknown>) => saApi.post("/superadmin/tenants", data),
  updateTenant:   (id: string, data: Record<string, unknown>) => saApi.put(`/superadmin/tenants/${id}`, data),
  deleteTenant:   (id: string) => saApi.delete(`/superadmin/tenants/${id}`),
  suspendTenant:  (id: string, reason?: string) => saApi.post(`/superadmin/tenants/${id}/suspend`, { reason }),
  activateTenant: (id: string) => saApi.post(`/superadmin/tenants/${id}/activate`),
  impersonate:    (id: string) => saApi.post(`/superadmin/tenants/${id}/impersonate`),
  updateLimits:   (id: string, limits: Record<string, number>) => saApi.put(`/superadmin/tenants/${id}/limits`, limits),
  updateModules:  (id: string, modules: Array<{ module: string; isEnabled: boolean }>) => saApi.put(`/superadmin/tenants/${id}/modules`, { modules }),
  resetPassword:  (id: string) => saApi.post(`/superadmin/tenants/${id}/reset-password`),
  getTenantUsers: (id: string) => saApi.get(`/superadmin/tenants/${id}/users`),
  getTenantAudit: (id: string) => saApi.get(`/superadmin/tenants/${id}/audit`),
  createTenantUser:      (id: string, data: { name: string; email: string; password?: string; role: string }) => saApi.post(`/superadmin/tenants/${id}/users`, data),
  updateTenantUser:      (id: string, userId: string, data: Record<string, unknown>) => saApi.put(`/superadmin/tenants/${id}/users/${userId}`, data),
  deleteTenantUser:      (id: string, userId: string) => saApi.delete(`/superadmin/tenants/${id}/users/${userId}`),
  resetTenantUserPassword: (id: string, userId: string) => saApi.post(`/superadmin/tenants/${id}/users/${userId}/reset-password`),
  getTenantProperties:   (id: string) => saApi.get(`/superadmin/tenants/${id}/properties`),
  createTenantProperty:  (id: string, data: Record<string, unknown>) => saApi.post(`/superadmin/tenants/${id}/properties`, data),
  updateTenantProperty:  (id: string, propertyId: string, data: Record<string, unknown>) => saApi.put(`/superadmin/tenants/${id}/properties/${propertyId}`, data),
  deleteTenantProperty:  (id: string, propertyId: string) => saApi.delete(`/superadmin/tenants/${id}/properties/${propertyId}`),

  // Settings
  getSettings:    () => saApi.get("/superadmin/settings"),
  updateSettings: (section: string, data: Record<string, unknown>) => saApi.put(`/superadmin/settings/${section}`, data),

  // Audit
  getAuditLogs:   (params?: Record<string, unknown>) => saApi.get("/superadmin/audit", { params }),

  // Places (property auto-fill)
  searchPlace:    (q: string) => saApi.get(`/superadmin/places/search?q=${encodeURIComponent(q)}`),
  getPlaceDetails:(placeId: string) => saApi.get(`/superadmin/places/details/${placeId}`),

  // Admin accounts
  getAdmins:         () => saApi.get("/superadmin/admins"),
  createAdmin:       (data: { name: string; email: string; password: string }) => saApi.post("/superadmin/admins", data),
  updateAdmin:       (id: string, data: Record<string, unknown>) => saApi.put(`/superadmin/admins/${id}`, data),
  deleteAdmin:       (id: string) => saApi.delete(`/superadmin/admins/${id}`),
  resetAdminPassword:(id: string, newPassword: string) => saApi.post(`/superadmin/admins/${id}/reset-password`, { newPassword }),
  changeMyPassword:  (currentPassword: string, newPassword: string) => saApi.post("/superadmin/admins/change-my-password", { currentPassword, newPassword }),
};

// Auth API
export const authApi = {
  login: (email: string, password: string) =>
    api.post("/auth/login", { email, password }),
  logout: () => api.post("/auth/logout"),
  me: () => api.get("/auth/me"),
};

// Reviews API
export const reviewsApi = {
  getAll: (params?: Record<string, unknown>) =>
    api.get("/reviews", { params }),
  getById: (id: string) => api.get(`/reviews/${id}`),
  sync: () => api.post("/reviews/sync"),
  reply: (id: string, text: string) =>
    api.post(`/reviews/${id}/reply`, { text }),
  updateReply: (id: string, replyId: string, text: string) =>
    api.put(`/reviews/${id}/reply/${replyId}`, { text }),
  deleteReply: (id: string, replyId: string) =>
    api.delete(`/reviews/${id}/reply/${replyId}`),
  // Google-only, unfiltered — the backend has never had a PDF branch here
  // (the old "csv"|"pdf" signature overstated it). For a real multi-channel,
  // range-aware export, use analyticsApi.exportCsv instead.
  export: (format: "csv") =>
    api.get("/reviews/export", { params: { format }, responseType: "blob" }),
};

// AI API
export const aiApi = {
  generateReply: (data: {
    reviewText: string;
    rating: number;
    reviewerName: string;
    tone: string;
    instructions?: string;
    reviewId?: string;
    channel?: "google" | "booking" | "expedia" | "agoda" | "tripadvisor";
  }) => api.post("/ai/generate-reply", data),
  improveReply: (text: string, tone: string) =>
    api.post("/ai/improve-reply", { text, tone }),
  analyzeSentiment: (text: string) =>
    api.post("/ai/analyze-sentiment", { text }),
  markUsed: (aiReplyId: string) =>
    api.post("/ai/mark-used", { aiReplyId }),
};

// Automation API — cross-channel AI reply approval queue
export const automationApi = {
  getPendingAiReplies: () => api.get("/automation/pending-ai-replies"),
};

// Analytics API
export const analyticsApi = {
  getSummary: (params?: { range?: string }) => api.get("/analytics/summary", { params }),
  getTrends: (period: "7d" | "30d" | "90d" | "1y") =>
    api.get("/analytics/trends", { params: { period } }),
  getRatingDistribution: (params?: { range?: string }) => api.get("/analytics/rating-distribution", { params }),
  getSentimentTrends: (period: string) =>
    api.get("/analytics/sentiment-trends", { params: { period } }),
  getKeywords: () => api.get("/analytics/keywords"),
  getMonthlyComparison: () => api.get("/analytics/monthly-comparison"),
  // Unified export across all 5 channels for the selected range.
  exportCsv: (range: string) => api.get("/analytics/export", { params: { range, format: "csv" }, responseType: "blob" }),
};

// Review QR Codes API — saved links (Google, other OTAs, custom) that get
// rendered as scannable QR codes on the Settings > QR Codes page.
export const reviewQrApi = {
  list:   () => api.get("/review-qr"),
  create: (data: { label: string; channel: string; url: string }) => api.post("/review-qr", data),
  update: (id: string, data: Partial<{ label: string; channel: string; url: string }>) => api.put(`/review-qr/${id}`, data),
  remove: (id: string) => api.delete(`/review-qr/${id}`),
};

// Which channels the Super Admin has activated for this tenant — drives the
// Sidebar's nav items (a deactivated channel hides its link entirely).
export const channelsApi = {
  getStatus: () => api.get("/channels/status"),
};

// Settings API
export const settingsApi = {
  get: () => api.get("/settings"),
  update: (section: string, data: Record<string, unknown>) =>
    api.put(`/settings/${section}`, data),
  testConnection: (type: "google" | "openai" | "email") =>
    api.post(`/settings/test/${type}`),
};

// Properties API — view/switch only. Adding, editing, and removing
// properties is Super-Admin-managed (see superAdminApi below).
export const propertiesApi = {
  getAll: () => api.get("/properties"),
  activate: (id: string) => api.post(`/properties/${id}/activate`),
};

// Branding API (public — platform white-label settings from Super Admin)
export const brandingApi = {
  get: () => api.get("/branding"),
};

// Google Integration API
export const googleApi = {
  getAuthUrl: () => api.get("/google/auth-url"),
  handleCallback: (code: string) =>
    api.post("/google/callback", { code }),
  disconnect: () => api.post("/google/disconnect"),
  getStatus: () => api.get("/google/status"),
  syncReviews: () => api.post("/google/sync"),
  getSyncLogs: () => api.get("/google/sync-logs"),
  discoverAccount: () => api.post("/google/discover"),
  getAccounts: () => api.get("/google/accounts"),
  getLocations: (accountId: string) => api.get("/google/locations", { params: { accountId } }),
};

// Booking.com Integration API
export const bookingComApi = {
  getDashboard: (params?: { hotelId?: string }) => api.get("/booking/dashboard", { params }),
  getReviews: (params?: Record<string, unknown>) => api.get("/booking/reviews", { params }),
  getReview: (id: string) => api.get(`/booking/reviews/${id}`),
  reply: (id: string, text: string) => api.post(`/booking/reviews/${id}/reply`, { text }),
  export: (format: "csv" | "xlsx" | "pdf", params?: Record<string, unknown>) =>
    api.get("/booking/reviews/export", { params: { ...params, format }, responseType: "blob" }),
  sync: (hotelId?: string, full?: boolean) => api.post("/booking/sync", { ...(hotelId ? { hotelId } : {}), ...(full ? { full: true } : {}) }),
  getSyncLogs: (hotelId?: string) => api.get("/booking/sync-logs", { params: hotelId ? { hotelId } : {} }),

  getConfig: (hotelId: string) => api.get(`/booking/hotels/${hotelId}/config`),
  saveConfig: (hotelId: string, data: Record<string, unknown>) => api.put(`/booking/hotels/${hotelId}/config`, data),
  testConnection: (hotelId: string) => api.post(`/booking/hotels/${hotelId}/test-connection`),
  enable: (hotelId: string) => api.post(`/booking/hotels/${hotelId}/enable`),
  disable: (hotelId: string) => api.post(`/booking/hotels/${hotelId}/disable`),
  getPropertyScore: (hotelId: string) => api.get(`/booking/hotels/${hotelId}/score`),
  getIframe: (hotelId: string) => api.get(`/booking/hotels/${hotelId}/iframe`),
  refreshReview: (id: string) => api.post(`/booking/reviews/${id}/refresh`),

  getPropertyAccess: () => api.get("/booking/property-access"),
  setPropertyAccess: (userId: string, hotelIds: string[]) => api.put(`/booking/property-access/${userId}`, { hotelIds }),
};

// Super Admin: Booking.com Integration Console
export const superAdminBookingApi = {
  getConnections: () => saApi.get("/superadmin/bookingcom"),
  getConnection: (id: string) => saApi.get(`/superadmin/bookingcom/${id}`),
  getLogs: (id: string) => saApi.get(`/superadmin/bookingcom/${id}/logs`),
  enable: (id: string) => saApi.post(`/superadmin/bookingcom/${id}/enable`),
  disable: (id: string) => saApi.post(`/superadmin/bookingcom/${id}/disable`),
  testConnection: (id: string) => saApi.post(`/superadmin/bookingcom/${id}/test-connection`),
  forceSync: (id: string, full?: boolean) => saApi.post(`/superadmin/bookingcom/${id}/force-sync`, full ? { full: true } : {}),
  resetCredentials: (id: string) => saApi.post(`/superadmin/bookingcom/${id}/reset-credentials`),
  getAllReviews: (params?: Record<string, unknown>) => saApi.get("/superadmin/bookingcom/reviews", { params }),
  getAnyReview: (id: string) => saApi.get(`/superadmin/bookingcom/reviews/${id}`),
  getAllProperties: () => saApi.get("/superadmin/bookingcom/properties"),
  createProperty: (data: Record<string, unknown>) => saApi.post("/superadmin/bookingcom/properties", data),
  updateProperty: (id: string, data: Record<string, unknown>) => saApi.put(`/superadmin/bookingcom/properties/${id}`, data),
  deleteProperty: (id: string) => saApi.delete(`/superadmin/bookingcom/properties/${id}`),
};

// Expedia Integration API
export const expediaApi = {
  getReviews: (params?: Record<string, unknown>) => api.get("/expedia/reviews", { params }),
  getReview: (id: string) => api.get(`/expedia/reviews/${id}`),
  reply: (id: string, text: string) => api.post(`/expedia/reviews/${id}/reply`, { text }),
  sync: (hotelId?: string) => api.post("/expedia/sync", hotelId ? { hotelId } : {}),
  getSyncLogs: (hotelId?: string) => api.get("/expedia/sync-logs", { params: hotelId ? { hotelId } : {} }),
};

// Super Admin: Expedia Integration Console
export const superAdminExpediaApi = {
  getConnections: () => saApi.get("/superadmin/expedia"),
  getConnection: (id: string) => saApi.get(`/superadmin/expedia/${id}`),
  getLogs: (id: string) => saApi.get(`/superadmin/expedia/${id}/logs`),
  enable: (id: string) => saApi.post(`/superadmin/expedia/${id}/enable`),
  disable: (id: string) => saApi.post(`/superadmin/expedia/${id}/disable`),
  testConnection: (id: string) => saApi.post(`/superadmin/expedia/${id}/test-connection`),
  forceSync: (id: string) => saApi.post(`/superadmin/expedia/${id}/force-sync`),
  getAllReviews: (params?: Record<string, unknown>) => saApi.get("/superadmin/expedia/reviews", { params }),
  getAllProperties: () => saApi.get("/superadmin/expedia/properties"),
  createProperty: (data: Record<string, unknown>) => saApi.post("/superadmin/expedia/properties", data),
  updateProperty: (id: string, data: Record<string, unknown>) => saApi.put(`/superadmin/expedia/properties/${id}`, data),
  deleteProperty: (id: string) => saApi.delete(`/superadmin/expedia/properties/${id}`),
};

export const agodaApi = {
  getReviews: (params?: Record<string, unknown>) => api.get("/agoda/reviews", { params }),
  getReview: (id: string) => api.get(`/agoda/reviews/${id}`),
  reply: (id: string, text: string) => api.post(`/agoda/reviews/${id}/reply`, { text }),
  sync: (hotelId?: string) => api.post("/agoda/sync", hotelId ? { hotelId } : {}),
  getSyncLogs: (hotelId?: string) => api.get("/agoda/sync-logs", { params: hotelId ? { hotelId } : {} }),
};

export const superAdminAgodaApi = {
  getConnections: () => saApi.get("/superadmin/agoda"),
  getConnection: (id: string) => saApi.get(`/superadmin/agoda/${id}`),
  getLogs: (id: string) => saApi.get(`/superadmin/agoda/${id}/logs`),
  enable: (id: string) => saApi.post(`/superadmin/agoda/${id}/enable`),
  disable: (id: string) => saApi.post(`/superadmin/agoda/${id}/disable`),
  testConnection: (id: string) => saApi.post(`/superadmin/agoda/${id}/test-connection`),
  forceSync: (id: string) => saApi.post(`/superadmin/agoda/${id}/force-sync`),
  getAllReviews: (params?: Record<string, unknown>) => saApi.get("/superadmin/agoda/reviews", { params }),
  createProperty: (data: Record<string, unknown>) => saApi.post("/superadmin/agoda/properties", data),
  updateProperty: (id: string, data: Record<string, unknown>) => saApi.put(`/superadmin/agoda/properties/${id}`, data),
  deleteProperty: (id: string) => saApi.delete(`/superadmin/agoda/properties/${id}`),
};


export const tripAdvisorApi = {
  getReviews: (params?: Record<string, unknown>) => api.get("/tripadvisor/reviews", { params }),
  getReview: (id: string) => api.get(`/tripadvisor/reviews/${id}`),
  reply: (id: string, text: string) => api.post(`/tripadvisor/reviews/${id}/reply`, { text }),
  sync: (hotelId?: string) => api.post("/tripadvisor/sync", hotelId ? { hotelId } : {}),
  getSyncLogs: (hotelId?: string) => api.get("/tripadvisor/sync-logs", { params: hotelId ? { hotelId } : {} }),
};

export const superAdminTripAdvisorApi = {
  getConnections: () => saApi.get("/superadmin/tripadvisor"),
  getConnection: (id: string) => saApi.get(`/superadmin/tripadvisor/${id}`),
  getLogs: (id: string) => saApi.get(`/superadmin/tripadvisor/${id}/logs`),
  enable: (id: string) => saApi.post(`/superadmin/tripadvisor/${id}/enable`),
  disable: (id: string) => saApi.post(`/superadmin/tripadvisor/${id}/disable`),
  testConnection: (id: string) => saApi.post(`/superadmin/tripadvisor/${id}/test-connection`),
  forceSync: (id: string) => saApi.post(`/superadmin/tripadvisor/${id}/force-sync`),
  getAllReviews: (params?: Record<string, unknown>) => saApi.get("/superadmin/tripadvisor/reviews", { params }),
  createProperty: (data: Record<string, unknown>) => saApi.post("/superadmin/tripadvisor/properties", data),
  updateProperty: (id: string, data: Record<string, unknown>) => saApi.put(`/superadmin/tripadvisor/properties/${id}`, data),
  deleteProperty: (id: string) => saApi.delete(`/superadmin/tripadvisor/properties/${id}`),
  search: (query: string, category?: string) => saApi.get("/superadmin/tripadvisor/search", { params: { query, category } }),
};

export const airbnbApi = {
  getReviews: (params?: Record<string, unknown>) => api.get("/airbnb/reviews", { params }),
  getReview: (id: string) => api.get(`/airbnb/reviews/${id}`),
  reply: (id: string, text: string) => api.post(`/airbnb/reviews/${id}/reply`, { text }),
  sync: (hotelId?: string) => api.post("/airbnb/sync", hotelId ? { hotelId } : {}),
  getSyncLogs: (hotelId?: string) => api.get("/airbnb/sync-logs", { params: hotelId ? { hotelId } : {} }),
};

export const superAdminAirbnbApi = {
  getConnections: () => saApi.get("/superadmin/airbnb"),
  getConnection: (id: string) => saApi.get(`/superadmin/airbnb/${id}`),
  getLogs: (id: string) => saApi.get(`/superadmin/airbnb/${id}/logs`),
  enable: (id: string) => saApi.post(`/superadmin/airbnb/${id}/enable`),
  disable: (id: string) => saApi.post(`/superadmin/airbnb/${id}/disable`),
  testConnection: (id: string) => saApi.post(`/superadmin/airbnb/${id}/test-connection`),
  forceSync: (id: string) => saApi.post(`/superadmin/airbnb/${id}/force-sync`),
  getAllReviews: (params?: Record<string, unknown>) => saApi.get("/superadmin/airbnb/reviews", { params }),
  createProperty: (data: Record<string, unknown>) => saApi.post("/superadmin/airbnb/properties", data),
  updateProperty: (id: string, data: Record<string, unknown>) => saApi.put(`/superadmin/airbnb/properties/${id}`, data),
  deleteProperty: (id: string) => saApi.delete(`/superadmin/airbnb/properties/${id}`),
  certificationCheck: (id: string) => saApi.post(`/superadmin/airbnb/${id}/certification-check`),
};

// Google is OAuth-connected per-tenant (not a multi-property adapter like
// the OTA channels) — read-only status list, no create/enable/disable here.
export const superAdminGoogleApi = {
  getConnections: () => saApi.get("/superadmin/google"),
};


// Notifications API
export const notificationsApi = {
  getAll: (params?: { page?: number; limit?: number; unreadOnly?: boolean }) =>
    api.get("/notifications", { params }),
  markRead: (id: string) => api.put(`/notifications/${id}/read`),
  markAllRead: () => api.put("/notifications/read-all"),
  delete: (id: string) => api.delete(`/notifications/${id}`),
  getCount: () => api.get("/notifications/unread-count"),
};
