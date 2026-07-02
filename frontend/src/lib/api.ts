import axios, { AxiosError, AxiosInstance } from "axios";
import Cookies from "js-cookie";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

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
      if (typeof window !== "undefined" && !window.location.pathname.startsWith("/superadmin")) {
        window.location.href = "/login";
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
      if (typeof window !== "undefined") window.location.href = "/superadmin/login";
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
  }) => api.post("/ai/generate-reply", data),
  improveReply: (text: string, tone: string) =>
    api.post("/ai/improve-reply", { text, tone }),
  analyzeSentiment: (text: string) =>
    api.post("/ai/analyze-sentiment", { text }),
  markUsed: (aiReplyId: string) =>
    api.post("/ai/mark-used", { aiReplyId }),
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

// Properties API
export const propertiesApi = {
  getAll: () => api.get("/properties"),
  create: (data: Record<string, unknown>) => api.post("/properties", data),
  update: (id: string, data: Record<string, unknown>) => api.put(`/properties/${id}`, data),
  delete: (id: string) => api.delete(`/properties/${id}`),
  activate: (id: string) => api.post(`/properties/${id}/activate`),
  searchPlace: (q: string) => api.get(`/properties/search?q=${encodeURIComponent(q)}`),
  getPlaceDetails: (placeId: string) => api.get(`/properties/place-details/${placeId}`),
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
  sync: (hotelId?: string) => api.post("/booking/sync", hotelId ? { hotelId } : {}),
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
  forceSync: (id: string) => saApi.post(`/superadmin/bookingcom/${id}/force-sync`),
  resetCredentials: (id: string) => saApi.post(`/superadmin/bookingcom/${id}/reset-credentials`),
  getAllReviews: (params?: Record<string, unknown>) => saApi.get("/superadmin/bookingcom/reviews", { params }),
  getAnyReview: (id: string) => saApi.get(`/superadmin/bookingcom/reviews/${id}`),
  getAllProperties: () => saApi.get("/superadmin/bookingcom/properties"),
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
