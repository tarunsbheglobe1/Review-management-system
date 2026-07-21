(function () {
  const { escapeHtml } = RMS.format;
  const { superAdminApi } = RMS.api;
  const MASKED_SENTINEL = "***masked***";

  const SECTIONS = [
    { id: "general", label: "General" }, { id: "security", label: "Security" }, { id: "google", label: "Google OAuth" },
    { id: "bookingcom", label: "Booking.com" }, { id: "expedia", label: "Expedia" }, { id: "agoda", label: "Agoda" },
    { id: "tripadvisor", label: "TripAdvisor" }, { id: "ai", label: "AI Settings" }, { id: "branding", label: "Branding" },
    { id: "billing", label: "Billing" }, { id: "maintenance", label: "Maintenance" },
  ];

  const SECTION_FIELDS = {
    general: [
      { key: "platformName", label: "Platform Name", placeholder: "eGlobe Reviews" },
      { key: "supportEmail", label: "Support Email", placeholder: "support@eglobe.com" },
      { key: "supportPhone", label: "Support Phone", placeholder: "+91 98765 00000" },
      { key: "defaultTimezone", label: "Default Timezone", placeholder: "Asia/Kolkata" },
      { key: "defaultCurrency", label: "Default Currency", placeholder: "INR" },
      { key: "defaultLanguage", label: "Default Language", placeholder: "en" },
    ],
    security: [
      { key: "maxLoginAttempts", label: "Max Login Attempts", placeholder: "5" },
      { key: "lockoutMinutes", label: "Lockout Duration (min)", placeholder: "30" },
      { key: "sessionTimeoutHours", label: "Session Timeout (hrs)", placeholder: "24" },
      { key: "requireMfa", label: "Require MFA", placeholder: "false" },
      { key: "ipWhitelistEnabled", label: "IP Whitelist Enabled", placeholder: "false" },
    ],
    google: [
      { key: "clientId", label: "Google OAuth Client ID", placeholder: "xxxx.apps.googleusercontent.com" },
      { key: "clientSecret", label: "Google OAuth Client Secret", type: "password", placeholder: "GOCSPX-…" },
      { key: "callbackUrl", label: "OAuth Callback URL", placeholder: "https://yourapp.com/api/google/callback" },
      { key: "apiKey", label: "Google Places API Key", type: "password", placeholder: "AIzaSy…" },
    ],
    bookingcom: [
      { key: "clientId", label: "Client ID (token-based auth)", placeholder: "e.g. 922B223E-7777-11F1-965A-30C2A929383C" },
      { key: "clientSecret", label: "Client Secret (token-based auth)", type: "password", placeholder: "Enter client secret" },
      { key: "username", label: "Machine Account Username (legacy Basic auth)", placeholder: "Enter username" },
      { key: "password", label: "Machine Account Password (legacy Basic auth)", type: "password", placeholder: "Enter password" },
    ],
    expedia: [
      { key: "apiKey", label: 'Username (OAuth2 client ID, e.g. "EQC...")', placeholder: "EQC..." },
      { key: "apiSecret", label: "Password (OAuth2 client secret)", type: "password", placeholder: "Enter Expedia API password" },
    ],
    agoda: [
      { key: "baseUrl", label: "API Base URL", placeholder: "https://your-agoda-feed-domain.example" },
      { key: "authMode", label: 'Auth Mode ("apikey" or "token")', placeholder: "apikey" },
      { key: "apiKey", label: "API Key (used when Auth Mode = apikey)", type: "password", placeholder: "Enter Agoda API key" },
      { key: "token", label: "Token (used when Auth Mode = token)", type: "password", placeholder: "Enter Agoda token" },
      { key: "siteId", label: "Site ID (required when Auth Mode = token)", placeholder: "Enter Agoda site ID" },
      { key: "languageId", label: "Review Language ID (mlanguage_id)", placeholder: "1" },
    ],
    tripadvisor: [
      { key: "apiKey", label: "Terra API Key", type: "password", placeholder: "Enter TripAdvisor Terra API key" },
      { key: "language", label: "Review Language", placeholder: "en" },
    ],
    ai: [
      { key: "provider", label: "AI Provider", placeholder: "openai" },
      { key: "model", label: "Model", placeholder: "gpt-4o-mini" },
      { key: "apiKey", label: "API Key", type: "password", placeholder: "sk-…" },
      { key: "maxTokens", label: "Max Tokens", placeholder: "500" },
      { key: "temperature", label: "Temperature", placeholder: "0.7" },
      { key: "globalRateLimit", label: "Global Rate Limit/min", placeholder: "100" },
    ],
    branding: [
      { key: "logoUrl", label: "Logo URL", placeholder: "https://…/logo.png" },
      { key: "primaryColor", label: "Primary Color", placeholder: "#7C3AED" },
      { key: "faviconUrl", label: "Favicon URL", placeholder: "https://…/fav.ico" },
      { key: "appName", label: "App Name", placeholder: "eGlobe Reviews" },
    ],
    billing: [
      { key: "currency", label: "Billing Currency", placeholder: "USD" },
      { key: "taxRate", label: "Tax Rate (%)", placeholder: "18" },
      { key: "trialDays", label: "Default Trial Days", placeholder: "14" },
      { key: "gatewayKey", label: "Payment Gateway Key", type: "password", placeholder: "rzp_live_…" },
    ],
    maintenance: [
      { key: "enabled", label: "Maintenance Mode", placeholder: "false" },
      { key: "message", label: "Message", placeholder: "We are under maintenance…" },
      { key: "allowedIps", label: "Allowed IPs", placeholder: "127.0.0.1,::1 (comma-separated)" },
    ],
  };

  let activeSection = "general";
  let values = {};
  let dirty = false;

  document.getElementById("sas-nav").innerHTML = SECTIONS.map(s => `<button class="list-group-item list-group-item-action ${s.id === activeSection ? "active" : ""}" data-section="${s.id}">${s.label}</button>`).join("");
  document.querySelectorAll("#sas-nav button").forEach(btn => btn.addEventListener("click", () => {
    if (dirty && !confirm("You have unsaved changes on this section. Switch tabs anyway?")) return;
    document.querySelectorAll("#sas-nav button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    activeSection = btn.getAttribute("data-section");
    dirty = false;
    renderFields();
  }));

  function fieldHtml(f) {
    const val = (values[activeSection] && values[activeSection][f.key]) || "";
    const isSecret = f.type === "password";
    const isMasked = val === MASKED_SENTINEL;
    const displayValue = isMasked ? "" : val;
    return `
      <div class="col-md-6">
        <label class="form-label small d-flex align-items-center gap-2">${escapeHtml(f.label)}${isMasked ? '<span class="badge text-bg-success-subtle text-success-emphasis" style="font-size:.6rem"><i class="bi bi-check2"></i> Saved</span>' : ""}</label>
        <div class="input-group">
          <input type="${isSecret ? "password" : "text"}" class="form-control rms-settings-field ${isMasked ? "border-success" : ""}" data-key="${f.key}"
            value="${escapeHtml(displayValue)}" placeholder="${isMasked ? "●●●●●●●●●●●●●●●● (saved — leave blank to keep, or type to replace)" : escapeHtml(f.placeholder || "")}">
          ${isSecret ? `<button class="btn btn-outline-secondary" type="button" data-toggle-pwd="1"><i class="bi bi-eye"></i></button>` : ""}
        </div>
      </div>`;
  }

  function renderFields() {
    const section = SECTIONS.find(s => s.id === activeSection);
    document.getElementById("sas-section-title").textContent = section.label;
    const fields = SECTION_FIELDS[activeSection] || [];
    document.getElementById("sas-fields").innerHTML = fields.map(fieldHtml).join("");
    document.getElementById("sas-save").classList.toggle("d-none", !dirty);

    document.querySelectorAll(".rms-settings-field").forEach(input => input.addEventListener("input", () => {
      values[activeSection] = values[activeSection] || {};
      values[activeSection][input.getAttribute("data-key")] = input.value;
      dirty = true;
      document.getElementById("sas-save").classList.remove("d-none");
    }));
    document.querySelectorAll('[data-toggle-pwd]').forEach(btn => btn.addEventListener("click", () => {
      const input = btn.previousElementSibling;
      input.type = input.type === "password" ? "text" : "password";
    }));
  }

  async function loadSettings() {
    try {
      const res = await superAdminApi.getSettings();
      const settings = (res.data.data && res.data.data.settings) || {};
      values = {};
      Object.entries(settings).forEach(([section, fields]) => {
        if (fields && typeof fields === "object") {
          const flat = {};
          Object.entries(fields).forEach(([k, v]) => { flat[k] = String(v == null ? "" : v); });
          values[section] = flat;
        }
      });
      dirty = false;
      renderFields();
    } catch {
      RMS.ui.toast.error("Failed to load settings");
    }
  }

  document.getElementById("sas-save").addEventListener("click", async () => {
    const fields = SECTION_FIELDS[activeSection] || [];
    const sectionValues = values[activeSection] || {};
    const payload = {};
    fields.forEach(f => { payload[f.key] = sectionValues[f.key] || ""; });
    const btn = document.getElementById("sas-save");
    btn.disabled = true;
    document.getElementById("sas-save-label").textContent = "Saving…";
    try {
      await superAdminApi.updateSettings(activeSection, payload);
      RMS.ui.toast.success("Settings saved");
      dirty = false;
      await loadSettings();
    } catch {
      RMS.ui.toast.error("Failed to save settings");
    } finally {
      btn.disabled = false;
      document.getElementById("sas-save-label").textContent = "Save Changes";
    }
  });

  document.getElementById("sas-refresh").addEventListener("click", () => {
    if (dirty && !confirm("You have unsaved changes. Refresh anyway?")) return;
    loadSettings();
  });

  renderFields();
  loadSettings();
})();
