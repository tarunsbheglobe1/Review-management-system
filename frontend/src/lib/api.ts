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
  getDashboard:   () => saApi.get("/superadmin/dashboard"),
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
  export: (format: "csv" | "pdf") =>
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
    channel?: "google" | "booking" | "expedia";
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
  getSummary: () => api.get("/analytics/summary"),
  getTrends: (period: "7d" | "30d" | "90d" | "1y") =>
    api.get("/analytics/trends", { params: { period } }),
  getRatingDistribution: () => api.get("/analytics/rating-distribution"),
  getSentimentTrends: (period: string) =>
    api.get("/analytics/sentiment-trends", { params: { period } }),
  getKeywords: () => api.get("/analytics/keywords"),
  getMonthlyComparison: () => api.get("/analytics/monthly-comparison"),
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
};


export const tripcomApi = {
  getReviews: (params?: Record<string, unknown>) => api.get("/tripcom/reviews", { params }),
  getReview: (id: string) => api.get(`/tripcom/reviews/${id}`),
  reply: (id: string, text: string) => api.post(`/tripcom/reviews/${id}/reply`, { text }),
  sync: (hotelId?: string) => api.post("/tripcom/sync", hotelId ? { hotelId } : {}),
  getSyncLogs: (hotelId?: string) => api.get("/tripcom/sync-logs", { params: hotelId ? { hotelId } : {} }),
};

export const superAdminTripComApi = {
  getConnections: () => saApi.get("/superadmin/tripcom"),
  getConnection: (id: string) => saApi.get(`/superadmin/tripcom/${id}`),
  getLogs: (id: string) => saApi.get(`/superadmin/tripcom/${id}/logs`),
  enable: (id: string) => saApi.post(`/superadmin/tripcom/${id}/enable`),
  disable: (id: string) => saApi.post(`/superadmin/tripcom/${id}/disable`),
  testConnection: (id: string) => saApi.post(`/superadmin/tripcom/${id}/test-connection`),
  forceSync: (id: string) => saApi.post(`/superadmin/tripcom/${id}/force-sync`),
  getAllReviews: (params?: Record<string, unknown>) => saApi.get("/superadmin/tripcom/reviews", { params }),
  createProperty: (data: Record<string, unknown>) => saApi.post("/superadmin/tripcom/properties", data),
  updateProperty: (id: string, data: Record<string, unknown>) => saApi.put(`/superadmin/tripcom/properties/${id}`, data),
  deleteProperty: (id: string) => saApi.delete(`/superadmin/tripcom/properties/${id}`),
};


export const hostelworldApi = {
  getReviews: (params?: Record<string, unknown>) => api.get("/hostelworld/reviews", { params }),
  getReview: (id: string) => api.get(`/hostelworld/reviews/${id}`),
  reply: (id: string, text: string) => api.post(`/hostelworld/reviews/${id}/reply`, { text }),
  sync: (hotelId?: string) => api.post("/hostelworld/sync", hotelId ? { hotelId } : {}),
  getSyncLogs: (hotelId?: string) => api.get("/hostelworld/sync-logs", { params: hotelId ? { hotelId } : {} }),
};

export const superAdminHostelworldApi = {
  getConnections: () => saApi.get("/superadmin/hostelworld"),
  getConnection: (id: string) => saApi.get(`/superadmin/hostelworld/${id}`),
  getLogs: (id: string) => saApi.get(`/superadmin/hostelworld/${id}/logs`),
  enable: (id: string) => saApi.post(`/superadmin/hostelworld/${id}/enable`),
  disable: (id: string) => saApi.post(`/superadmin/hostelworld/${id}/disable`),
  testConnection: (id: string) => saApi.post(`/superadmin/hostelworld/${id}/test-connection`),
  forceSync: (id: string) => saApi.post(`/superadmin/hostelworld/${id}/force-sync`),
  getAllReviews: (params?: Record<string, unknown>) => saApi.get("/superadmin/hostelworld/reviews", { params }),
  createProperty: (data: Record<string, unknown>) => saApi.post("/superadmin/hostelworld/properties", data),
  updateProperty: (id: string, data: Record<string, unknown>) => saApi.put(`/superadmin/hostelworld/properties/${id}`, data),
  deleteProperty: (id: string) => saApi.delete(`/superadmin/hostelworld/properties/${id}`),
};


export const hotelbedsApi = {
  getReviews: (params?: Record<string, unknown>) => api.get("/hotelbeds/reviews", { params }),
  getReview: (id: string) => api.get(`/hotelbeds/reviews/${id}`),
  reply: (id: string, text: string) => api.post(`/hotelbeds/reviews/${id}/reply`, { text }),
  sync: (hotelId?: string) => api.post("/hotelbeds/sync", hotelId ? { hotelId } : {}),
  getSyncLogs: (hotelId?: string) => api.get("/hotelbeds/sync-logs", { params: hotelId ? { hotelId } : {} }),
};

export const superAdminHotelbedsApi = {
  getConnections: () => saApi.get("/superadmin/hotelbeds"),
  getConnection: (id: string) => saApi.get(`/superadmin/hotelbeds/${id}`),
  getLogs: (id: string) => saApi.get(`/superadmin/hotelbeds/${id}/logs`),
  enable: (id: string) => saApi.post(`/superadmin/hotelbeds/${id}/enable`),
  disable: (id: string) => saApi.post(`/superadmin/hotelbeds/${id}/disable`),
  testConnection: (id: string) => saApi.post(`/superadmin/hotelbeds/${id}/test-connection`),
  forceSync: (id: string) => saApi.post(`/superadmin/hotelbeds/${id}/force-sync`),
  getAllReviews: (params?: Record<string, unknown>) => saApi.get("/superadmin/hotelbeds/reviews", { params }),
  createProperty: (data: Record<string, unknown>) => saApi.post("/superadmin/hotelbeds/properties", data),
  updateProperty: (id: string, data: Record<string, unknown>) => saApi.put(`/superadmin/hotelbeds/properties/${id}`, data),
  deleteProperty: (id: string) => saApi.delete(`/superadmin/hotelbeds/properties/${id}`),
};


export const travelokaApi = {
  getReviews: (params?: Record<string, unknown>) => api.get("/traveloka/reviews", { params }),
  getReview: (id: string) => api.get(`/traveloka/reviews/${id}`),
  reply: (id: string, text: string) => api.post(`/traveloka/reviews/${id}/reply`, { text }),
  sync: (hotelId?: string) => api.post("/traveloka/sync", hotelId ? { hotelId } : {}),
  getSyncLogs: (hotelId?: string) => api.get("/traveloka/sync-logs", { params: hotelId ? { hotelId } : {} }),
};

export const superAdminTravelokaApi = {
  getConnections: () => saApi.get("/superadmin/traveloka"),
  getConnection: (id: string) => saApi.get(`/superadmin/traveloka/${id}`),
  getLogs: (id: string) => saApi.get(`/superadmin/traveloka/${id}/logs`),
  enable: (id: string) => saApi.post(`/superadmin/traveloka/${id}/enable`),
  disable: (id: string) => saApi.post(`/superadmin/traveloka/${id}/disable`),
  testConnection: (id: string) => saApi.post(`/superadmin/traveloka/${id}/test-connection`),
  forceSync: (id: string) => saApi.post(`/superadmin/traveloka/${id}/force-sync`),
  getAllReviews: (params?: Record<string, unknown>) => saApi.get("/superadmin/traveloka/reviews", { params }),
  createProperty: (data: Record<string, unknown>) => saApi.post("/superadmin/traveloka/properties", data),
  updateProperty: (id: string, data: Record<string, unknown>) => saApi.put(`/superadmin/traveloka/properties/${id}`, data),
  deleteProperty: (id: string) => saApi.delete(`/superadmin/traveloka/properties/${id}`),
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
