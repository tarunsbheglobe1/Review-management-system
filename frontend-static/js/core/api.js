// fetch() wrapper + every API module from frontend/src/lib/api.ts, ported
// 1:1 by name so each page's JS stays a close structural cousin of its
// React source. Resolves to {data: json} on success (mirrors axios' res.data
// so ported call-sites' `.then(r => r.data.data)` pattern needs no rewrite).
// Throws {response:{status, data}} on non-2xx (axios-error shim) so ported
// error handling (`err?.response?.data?.error`) keeps working unchanged.
(function () {
  function buildQuery(params) {
    if (!params) return "";
    const usp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") usp.append(k, v);
    });
    const qs = usp.toString();
    return qs ? `?${qs}` : "";
  }

  function makeRequester(tokenNamespace, onUnauthorized) {
    return async function request(method, path, { params, data, responseType } = {}) {
      const token = RMS.auth[tokenNamespace].getToken();
      const headers = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;

      let res;
      try {
        res = await fetch(RMS_CONFIG.API_URL + path + buildQuery(params), {
          method,
          headers,
          body: data !== undefined ? JSON.stringify(data) : undefined,
        });
      } catch (networkErr) {
        throw { response: null, message: "Network error — is the backend reachable?" };
      }

      if (res.status === 401) {
        RMS.auth[tokenNamespace].logout();
        onUnauthorized();
      }

      if (responseType === "blob") {
        if (!res.ok) throw { response: { status: res.status, data: await safeJson(res) } };
        return { data: await res.blob(), headers: res.headers };
      }

      const body = await safeJson(res);
      if (!res.ok) throw { response: { status: res.status, data: body } };
      return { data: body };
    };
  }

  async function safeJson(res) {
    try { return await res.json(); } catch { return null; }
  }

  const tenantRequest = makeRequester("tenant", () => {
    if (!location.pathname.startsWith("/superadmin/")) location.href = "/login.html";
  });
  const saRequest = makeRequester("superadmin", () => {
    location.href = "/superadmin/login.html";
  });

  const api = {
    get: (path, opts) => tenantRequest("GET", path, opts),
    post: (path, data, opts) => tenantRequest("POST", path, { ...(opts || {}), data }),
    put: (path, data, opts) => tenantRequest("PUT", path, { ...(opts || {}), data }),
    delete: (path, opts) => tenantRequest("DELETE", path, opts),
  };
  const saApi = {
    get: (path, opts) => saRequest("GET", path, opts),
    post: (path, data, opts) => saRequest("POST", path, { ...(opts || {}), data }),
    put: (path, data, opts) => saRequest("PUT", path, { ...(opts || {}), data }),
    delete: (path, opts) => saRequest("DELETE", path, opts),
  };

  // ── Tenant API modules (mirrors lib/api.ts) ──────────────────────────────
  const authApi = {
    login: (email, password) => api.post("/auth/login", { email, password }),
    logout: () => api.post("/auth/logout"),
    me: () => api.get("/auth/me"),
  };

  const reviewsApi = {
    getAll: (params) => api.get("/reviews", { params }),
    getById: (id) => api.get(`/reviews/${id}`),
    sync: () => api.post("/reviews/sync"),
    reply: (id, text) => api.post(`/reviews/${id}/reply`, { text }),
    updateReply: (id, replyId, text) => api.put(`/reviews/${id}/reply/${replyId}`, { text }),
    deleteReply: (id, replyId) => api.delete(`/reviews/${id}/reply/${replyId}`),
    export: (format) => api.get("/reviews/export", { params: { format }, responseType: "blob" }),
  };

  const aiApi = {
    generateReply: (data) => api.post("/ai/generate-reply", data),
    improveReply: (text, tone) => api.post("/ai/improve-reply", { text, tone }),
    analyzeSentiment: (text) => api.post("/ai/analyze-sentiment", { text }),
    markUsed: (aiReplyId) => api.post("/ai/mark-used", { aiReplyId }),
  };

  const automationApi = {
    getPendingAiReplies: () => api.get("/automation/pending-ai-replies"),
  };

  const analyticsApi = {
    getSummary: (params) => api.get("/analytics/summary", { params }),
    getTrends: (period) => api.get("/analytics/trends", { params: { period } }),
    getRatingDistribution: (params) => api.get("/analytics/rating-distribution", { params }),
    getSentimentTrends: (period) => api.get("/analytics/sentiment-trends", { params: { period } }),
    getKeywords: () => api.get("/analytics/keywords"),
    getMonthlyComparison: () => api.get("/analytics/monthly-comparison"),
    exportCsv: (range) => api.get("/analytics/export", { params: { range, format: "csv" }, responseType: "blob" }),
  };

  const reviewQrApi = {
    list: () => api.get("/review-qr"),
    create: (data) => api.post("/review-qr", data),
    update: (id, data) => api.put(`/review-qr/${id}`, data),
    remove: (id) => api.delete(`/review-qr/${id}`),
  };

  const channelsApi = {
    getStatus: () => api.get("/channels/status"),
  };

  const settingsApi = {
    get: () => api.get("/settings"),
    update: (section, data) => api.put(`/settings/${section}`, data),
    testConnection: (type) => api.post(`/settings/test/${type}`),
  };

  const propertiesApi = {
    getAll: () => api.get("/properties"),
    activate: (id) => api.post(`/properties/${id}/activate`),
  };

  const brandingApi = { get: () => api.get("/branding") };

  const googleApi = {
    getAuthUrl: () => api.get("/google/auth-url"),
    handleCallback: (code) => api.post("/google/callback", { code }),
    disconnect: () => api.post("/google/disconnect"),
    getStatus: () => api.get("/google/status"),
    syncReviews: () => api.post("/google/sync"),
    getSyncLogs: () => api.get("/google/sync-logs"),
    discoverAccount: () => api.post("/google/discover"),
    getAccounts: () => api.get("/google/accounts"),
    getLocations: (accountId) => api.get("/google/locations", { params: { accountId } }),
  };

  const bookingComApi = {
    getDashboard: (params) => api.get("/booking/dashboard", { params }),
    getReviews: (params) => api.get("/booking/reviews", { params }),
    getReview: (id) => api.get(`/booking/reviews/${id}`),
    reply: (id, text) => api.post(`/booking/reviews/${id}/reply`, { text }),
    export: (format, params) => api.get("/booking/reviews/export", { params: { ...params, format }, responseType: "blob" }),
    sync: (hotelId, full) => api.post("/booking/sync", { ...(hotelId ? { hotelId } : {}), ...(full ? { full: true } : {}) }),
    getSyncLogs: (hotelId) => api.get("/booking/sync-logs", { params: hotelId ? { hotelId } : {} }),
    getConfig: (hotelId) => api.get(`/booking/hotels/${hotelId}/config`),
    saveConfig: (hotelId, data) => api.put(`/booking/hotels/${hotelId}/config`, data),
    testConnection: (hotelId) => api.post(`/booking/hotels/${hotelId}/test-connection`),
    enable: (hotelId) => api.post(`/booking/hotels/${hotelId}/enable`),
    disable: (hotelId) => api.post(`/booking/hotels/${hotelId}/disable`),
    getPropertyScore: (hotelId) => api.get(`/booking/hotels/${hotelId}/score`),
    getIframe: (hotelId) => api.get(`/booking/hotels/${hotelId}/iframe`),
    refreshReview: (id) => api.post(`/booking/reviews/${id}/refresh`),
    getPropertyAccess: () => api.get("/booking/property-access"),
    setPropertyAccess: (userId, hotelIds) => api.put(`/booking/property-access/${userId}`, { hotelIds }),
  };

  const expediaApi = {
    getReviews: (params) => api.get("/expedia/reviews", { params }),
    getReview: (id) => api.get(`/expedia/reviews/${id}`),
    reply: (id, text) => api.post(`/expedia/reviews/${id}/reply`, { text }),
    sync: (hotelId) => api.post("/expedia/sync", hotelId ? { hotelId } : {}),
    getSyncLogs: (hotelId) => api.get("/expedia/sync-logs", { params: hotelId ? { hotelId } : {} }),
  };

  const agodaApi = {
    getReviews: (params) => api.get("/agoda/reviews", { params }),
    getReview: (id) => api.get(`/agoda/reviews/${id}`),
    reply: (id, text) => api.post(`/agoda/reviews/${id}/reply`, { text }),
    sync: (hotelId) => api.post("/agoda/sync", hotelId ? { hotelId } : {}),
    getSyncLogs: (hotelId) => api.get("/agoda/sync-logs", { params: hotelId ? { hotelId } : {} }),
  };

  const tripAdvisorApi = {
    getReviews: (params) => api.get("/tripadvisor/reviews", { params }),
    getReview: (id) => api.get(`/tripadvisor/reviews/${id}`),
    reply: (id, text) => api.post(`/tripadvisor/reviews/${id}/reply`, { text }),
    sync: (hotelId) => api.post("/tripadvisor/sync", hotelId ? { hotelId } : {}),
    getSyncLogs: (hotelId) => api.get("/tripadvisor/sync-logs", { params: hotelId ? { hotelId } : {} }),
  };

  const airbnbApi = {
    getReviews: (params) => api.get("/airbnb/reviews", { params }),
    getReview: (id) => api.get(`/airbnb/reviews/${id}`),
    reply: (id, text) => api.post(`/airbnb/reviews/${id}/reply`, { text }),
    sync: (hotelId) => api.post("/airbnb/sync", hotelId ? { hotelId } : {}),
    getSyncLogs: (hotelId) => api.get("/airbnb/sync-logs", { params: hotelId ? { hotelId } : {} }),
  };

  const notificationsApi = {
    getAll: (params) => api.get("/notifications", { params }),
    markRead: (id) => api.put(`/notifications/${id}/read`),
    markAllRead: () => api.put("/notifications/read-all"),
    delete: (id) => api.delete(`/notifications/${id}`),
    getCount: () => api.get("/notifications/unread-count"),
  };

  // Not in lib/api.ts as dedicated modules — pages hit the raw `api`
  // instance directly for these (team/billing/admin pages).
  const teamsApi = {
    getAll: (businessId) => api.get(`/teams?businessId=${businessId}`),
    create: (data) => api.post("/teams", data),
    removeMember: (teamId, userId) => api.delete(`/teams/${teamId}/members/${userId}`),
  };
  const billingApi = {
    getPlans: () => api.get("/billing/plans"),
    getSubscription: (businessId) => api.get(`/billing/subscription?businessId=${businessId}`),
    checkout: (planId, businessId) => api.post("/billing/checkout", { planId, businessId }),
    portal: (businessId) => api.post("/billing/portal", { businessId }),
  };
  const adminApi = {
    getStats: () => api.get("/admin/stats"),
    getUsers: (search) => api.get(`/admin/users?limit=20${search ? `&search=${encodeURIComponent(search)}` : ""}`),
    getBusinesses: () => api.get("/admin/businesses?limit=20"),
    getAuditLogs: () => api.get("/admin/audit-logs?limit=30"),
  };

  // ── Super Admin API modules ───────────────────────────────────────────────
  const superAdminApi = {
    login: (email, password) => saApi.post("/superadmin/auth/login", { email, password }),
    me: () => saApi.get("/superadmin/auth/me"),
    logout: () => saApi.post("/superadmin/auth/logout"),
    changePassword: (currentPassword, newPassword) => saApi.post("/superadmin/auth/change-password", { currentPassword, newPassword }),

    getDashboard: (params) => saApi.get("/superadmin/dashboard", { params }),
    getActivity: () => saApi.get("/superadmin/dashboard/activity"),
    getSystemHealth: () => saApi.get("/superadmin/dashboard/system-health"),

    getTenants: (params) => saApi.get("/superadmin/tenants", { params }),
    getTenant: (id) => saApi.get(`/superadmin/tenants/${id}`),
    createTenant: (data) => saApi.post("/superadmin/tenants", data),
    updateTenant: (id, data) => saApi.put(`/superadmin/tenants/${id}`, data),
    deleteTenant: (id) => saApi.delete(`/superadmin/tenants/${id}`),
    suspendTenant: (id, reason) => saApi.post(`/superadmin/tenants/${id}/suspend`, { reason }),
    activateTenant: (id) => saApi.post(`/superadmin/tenants/${id}/activate`),
    impersonate: (id) => saApi.post(`/superadmin/tenants/${id}/impersonate`),
    updateLimits: (id, limits) => saApi.put(`/superadmin/tenants/${id}/limits`, limits),
    updateModules: (id, modules) => saApi.put(`/superadmin/tenants/${id}/modules`, { modules }),
    resetPassword: (id) => saApi.post(`/superadmin/tenants/${id}/reset-password`),
    getTenantUsers: (id) => saApi.get(`/superadmin/tenants/${id}/users`),
    getTenantAudit: (id) => saApi.get(`/superadmin/tenants/${id}/audit`),
    createTenantUser: (id, data) => saApi.post(`/superadmin/tenants/${id}/users`, data),
    updateTenantUser: (id, userId, data) => saApi.put(`/superadmin/tenants/${id}/users/${userId}`, data),
    deleteTenantUser: (id, userId) => saApi.delete(`/superadmin/tenants/${id}/users/${userId}`),
    resetTenantUserPassword: (id, userId) => saApi.post(`/superadmin/tenants/${id}/users/${userId}/reset-password`),
    getTenantProperties: (id) => saApi.get(`/superadmin/tenants/${id}/properties`),
    createTenantProperty: (id, data) => saApi.post(`/superadmin/tenants/${id}/properties`, data),
    updateTenantProperty: (id, propertyId, data) => saApi.put(`/superadmin/tenants/${id}/properties/${propertyId}`, data),
    deleteTenantProperty: (id, propertyId) => saApi.delete(`/superadmin/tenants/${id}/properties/${propertyId}`),

    getSettings: () => saApi.get("/superadmin/settings"),
    updateSettings: (section, data) => saApi.put(`/superadmin/settings/${section}`, data),

    getAuditLogs: (params) => saApi.get("/superadmin/audit", { params }),

    searchPlace: (q) => saApi.get(`/superadmin/places/search?q=${encodeURIComponent(q)}`),
    getPlaceDetails: (placeId) => saApi.get(`/superadmin/places/details/${placeId}`),

    getAdmins: () => saApi.get("/superadmin/admins"),
    createAdmin: (data) => saApi.post("/superadmin/admins", data),
    updateAdmin: (id, data) => saApi.put(`/superadmin/admins/${id}`, data),
    deleteAdmin: (id) => saApi.delete(`/superadmin/admins/${id}`),
    resetAdminPassword: (id, newPassword) => saApi.post(`/superadmin/admins/${id}/reset-password`, { newPassword }),
    changeMyPassword: (currentPassword, newPassword) => saApi.post("/superadmin/admins/change-my-password", { currentPassword, newPassword }),
  };

  function makeChannelSaApi(prefix, extra) {
    return Object.assign({
      getConnections: () => saApi.get(`/superadmin/${prefix}`),
      getConnection: (id) => saApi.get(`/superadmin/${prefix}/${id}`),
      getLogs: (id) => saApi.get(`/superadmin/${prefix}/${id}/logs`),
      enable: (id) => saApi.post(`/superadmin/${prefix}/${id}/enable`),
      disable: (id) => saApi.post(`/superadmin/${prefix}/${id}/disable`),
      testConnection: (id) => saApi.post(`/superadmin/${prefix}/${id}/test-connection`),
      forceSync: (id, full) => saApi.post(`/superadmin/${prefix}/${id}/force-sync`, full ? { full: true } : {}),
      getAllReviews: (params) => saApi.get(`/superadmin/${prefix}/reviews`, { params }),
      getAllProperties: () => saApi.get(`/superadmin/${prefix}/properties`),
      createProperty: (data) => saApi.post(`/superadmin/${prefix}/properties`, data),
      updateProperty: (id, data) => saApi.put(`/superadmin/${prefix}/properties/${id}`, data),
      deleteProperty: (id) => saApi.delete(`/superadmin/${prefix}/properties/${id}`),
    }, extra || {});
  }

  const superAdminBookingApi = makeChannelSaApi("bookingcom", {
    resetCredentials: (id) => saApi.post(`/superadmin/bookingcom/${id}/reset-credentials`),
    getAnyReview: (id) => saApi.get(`/superadmin/bookingcom/reviews/${id}`),
  });
  const superAdminExpediaApi = makeChannelSaApi("expedia");
  const superAdminAgodaApi = makeChannelSaApi("agoda");
  const superAdminTripAdvisorApi = Object.assign(makeChannelSaApi("tripadvisor"), {
    search: (query, category) => saApi.get("/superadmin/tripadvisor/search", { params: { query, category } }),
  });
  const superAdminAirbnbApi = Object.assign(makeChannelSaApi("airbnb"), {
    certificationCheck: (id) => saApi.post(`/superadmin/airbnb/${id}/certification-check`),
  });
  const superAdminGoogleApi = { getConnections: () => saApi.get("/superadmin/google") };

  window.RMS = window.RMS || {};
  window.RMS.api = {
    authApi, reviewsApi, aiApi, automationApi, analyticsApi, reviewQrApi,
    channelsApi, settingsApi, propertiesApi, brandingApi, googleApi,
    bookingComApi, expediaApi, agodaApi, tripAdvisorApi, airbnbApi,
    notificationsApi, teamsApi, billingApi, adminApi,
    superAdminApi, superAdminBookingApi, superAdminExpediaApi,
    superAdminAgodaApi, superAdminTripAdvisorApi, superAdminAirbnbApi,
    superAdminGoogleApi,
  };
})();
