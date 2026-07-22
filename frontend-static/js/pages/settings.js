(function () {
  const { escapeHtml, formatRelativeTime } = RMS.format;
  const { settingsApi, googleApi, analyticsApi, reviewQrApi } = RMS.api;

  const AMENITIES = [
    ["pool", "Swimming Pool", "bi-water"], ["spa", "Spa & Wellness", "bi-stars"], ["gym", "Fitness Center", "bi-bicycle"],
    ["restaurant", "Restaurant", "bi-cup-hot"], ["bar", "Bar / Lounge", "bi-cup-straw"], ["parking", "Free Parking", "bi-car-front"],
    ["wifi", "Free Wi-Fi", "bi-wifi"], ["roomService", "Room Service", "bi-bell"], ["airportShuttle", "Airport Shuttle", "bi-airplane"],
    ["petFriendly", "Pet Friendly", "bi-emoji-smile"], ["breakfast", "Breakfast Included", "bi-egg-fried"], ["conferenceRoom", "Conference Room", "bi-easel"],
    ["laundry", "Laundry Service", "bi-basket"], ["beachfront", "Beachfront", "bi-water"], ["frontDesk24h", "24h Front Desk", "bi-clock"], ["evCharging", "EV Charging", "bi-lightning-charge"],
  ];

  let allSettings = {};
  let amenities = {};
  let languages = ["English"];

  // ── Nav ──────────────────────────────────────────────────────────────────
  document.querySelectorAll("#set-nav button").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll("#set-nav button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const section = btn.getAttribute("data-section");
    ["integration", "google", "openai", "business", "qrcodes"].forEach(s => document.getElementById(`set-${s}`).classList.toggle("d-none", s !== section));
    if (section === "qrcodes" && !loadedQr) loadQrCodes();
  }));

  // ── Integration section ──────────────────────────────────────────────────
  const currentUser = RMS.auth.tenant.getUser() || {};
  const canManageGoogle = ["OWNER", "ADMIN"].includes(currentUser.role);

  async function loadIntegration() {
    let status = {};
    try { status = (await googleApi.getStatus()).data.data || {}; } catch {}
    const connected = !!status.connected;
    document.getElementById("set-conn-emoji").textContent = connected ? "🔗" : "🔌";
    document.getElementById("set-conn-badge").className = "badge rounded-pill " + (connected ? "text-bg-success-subtle text-success-emphasis" : "text-bg-secondary-subtle text-secondary-emphasis");
    document.getElementById("set-conn-badge").innerHTML = connected ? '<i class="bi bi-check2 me-1"></i>Connected' : '<i class="bi bi-x me-1"></i>Not Connected';
    document.getElementById("set-conn-detail").textContent = connected
      ? `${status.businessName || "Your Business"}${status.location ? " · " + status.location : ""}${status.lastSyncAt ? ` · Last synced ${formatRelativeTime(status.lastSyncAt)}` : ""}`
      : "Connect to start fetching and managing reviews";
    document.getElementById("set-sync-now").classList.toggle("d-none", !connected);

    document.getElementById("set-conn-owner-note").classList.toggle("d-none", canManageGoogle);
    document.getElementById("set-connect-google").classList.toggle("d-none", !canManageGoogle || connected);
    document.getElementById("set-disconnect-google").classList.toggle("d-none", !canManageGoogle || !connected);
    document.getElementById("set-discover-account").classList.toggle("d-none", !canManageGoogle || !connected || !!status.businessConfigured);

    if (connected) {
      let summary = {};
      try { summary = (await analyticsApi.getSummary()).data.data || {}; } catch {}
      document.getElementById("set-stats-row").classList.remove("d-none");
      document.getElementById("set-stats-row").innerHTML = [
        ["bi-file-text", "text-primary", "Total Reviews", status.totalReviews != null ? status.totalReviews : (summary.totalReviews != null ? summary.totalReviews : "—")],
        ["bi-clock", "text-success", "Last Sync", status.lastSyncAt ? formatRelativeTime(status.lastSyncAt) : "Never"],
        ["bi-bar-chart", "text-warning", "Avg Rating", summary.averageRating != null ? Number(summary.averageRating).toFixed(1) + " ★" : "—"],
        ["bi-lightning", "text-purple", "Reply Rate", summary.replyRate != null ? Math.round(summary.replyRate) + "%" : "—"],
      ].map(([icon, color, label, value]) => `<div class="col-6 col-md-3"><div class="card h-100"><div class="card-body">
        <div class="rms-stat-icon bg-body-tertiary mb-2" style="width:1.75rem;height:1.75rem"><i class="bi ${icon} ${color}" style="font-size:.8rem"></i></div>
        <div class="fw-bold">${value}</div><div class="small text-body-secondary">${label}</div>
      </div></div></div>`).join("");

      let logs = [];
      try { logs = (await googleApi.getSyncLogs()).data.data || []; } catch {}
      document.getElementById("set-synclog-tbody").innerHTML = logs.length ? logs.slice(0, 10).map(log => `<tr>
        <td>${log.status === "success" ? '<span class="text-success small"><i class="bi bi-check2"></i> Success</span>' : log.status === "running" ? '<span class="text-primary small"><i class="bi bi-arrow-repeat"></i> Running</span>' : '<span class="text-danger small"><i class="bi bi-x"></i> Failed</span>'}</td>
        <td class="small">${log.reviewsSynced}</td>
        <td class="small">${log.newReviews > 0 ? `<span class="text-primary">+${log.newReviews}</span>` : "—"}</td>
        <td class="small text-body-secondary">${formatRelativeTime(log.startedAt)}</td>
        <td class="small text-body-secondary">${log.status === "success" && log.duration != null ? log.duration + "s" : log.error ? `<span class="text-danger">${escapeHtml(log.error)}</span>` : "—"}</td>
      </tr>`).join("") : `<tr><td colspan="5" class="text-center text-body-secondary small py-3">${connected ? 'No syncs yet — click "Sync Now" to fetch reviews' : "Connect Google to see sync history"}</td></tr>`;
    }

    document.getElementById("set-security-list").innerHTML = [
      [connected ? "bi-check2" : "bi-exclamation-circle", connected ? "text-success" : "text-warning", "Business Profile API", connected ? "Read & reply to reviews — connected" : "Not connected"],
      [connected ? "bi-check2" : "bi-exclamation-circle", connected ? "text-success" : "text-warning", "Google Places API", "Fetch business details and ratings"],
      [connected ? "bi-check2" : "bi-x", connected ? "text-success" : "text-body-secondary", "OAuth 2.0", connected ? "Secure token-based access active" : "Not authenticated"],
      ["bi-shield", "text-primary", "Token Auto-refresh", "Automatic re-authentication"],
    ].map(([icon, color, label, desc]) => `<div class="d-flex align-items-center gap-2 p-2 bg-body-tertiary rounded-3 mb-1">
      <i class="bi ${icon} ${color}"></i><div><div class="fw-medium" style="font-size:.75rem">${label}</div><div class="text-body-secondary" style="font-size:.7rem">${desc}</div></div>
    </div>`).join("");
  }

  document.getElementById("set-sync-now").addEventListener("click", async () => {
    const btn = document.getElementById("set-sync-now");
    btn.disabled = true;
    document.getElementById("set-sync-now-label").textContent = "Syncing...";
    try {
      const res = await googleApi.syncReviews();
      const count = (res.data.data && res.data.data.newReviews) || 0;
      RMS.ui.toast.success("Sync complete!", `${count} new review${count !== 1 ? "s" : ""} fetched from Google.`);
      loadIntegration();
    } catch {
      RMS.ui.toast.error("Sync failed. Check your Google connection.");
    } finally {
      btn.disabled = false;
      document.getElementById("set-sync-now-label").textContent = "Sync Now";
    }
  });

  document.getElementById("set-connect-google").addEventListener("click", async (e) => {
    e.target.disabled = true;
    try {
      const res = await googleApi.getAuthUrl();
      const { url, configured } = res.data.data || {};
      if (!configured || !url) {
        RMS.ui.toast.error("Google OAuth isn't configured yet — ask your Super Admin to set the Client ID/Secret in Global Settings.");
        return;
      }
      location.href = url;
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Could not start the Google connection.");
    } finally {
      e.target.disabled = false;
    }
  });

  document.getElementById("set-disconnect-google").addEventListener("click", async (e) => {
    if (!confirm("Disconnect this Google Business Profile? You'll need to reconnect to sync or reply to reviews via Google.")) return;
    e.target.disabled = true;
    try {
      await googleApi.disconnect();
      RMS.ui.toast.success("Google account disconnected");
      loadIntegration();
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to disconnect");
    } finally {
      e.target.disabled = false;
    }
  });

  document.getElementById("set-discover-account").addEventListener("click", async (e) => {
    e.target.disabled = true;
    try {
      const res = await googleApi.discoverAccount();
      RMS.ui.toast.success(res.data.message || "Account discovered");
      loadIntegration();
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Discover Account failed");
    } finally {
      e.target.disabled = false;
    }
  });

  // Google's OAuth redirect lands back here with ?connected=true or ?error=...
  (function handleOAuthRedirect() {
    const params = new URLSearchParams(location.search);
    if (params.has("connected")) {
      RMS.ui.toast.success("Google account connected successfully!");
      history.replaceState(null, "", location.pathname);
    } else if (params.has("error")) {
      RMS.ui.toast.error(decodeURIComponent(params.get("error")));
      history.replaceState(null, "", location.pathname);
    }
  })();

  // ── Google API Keys section ──────────────────────────────────────────────
  async function loadGoogleSection() {
    const g = allSettings.google || {};
    document.getElementById("set-google-placeid").value = g.placeId || "Not configured";
    document.getElementById("set-google-accountid").value = g.accountId || "";
    document.getElementById("set-google-locationid").value = g.locationId || "";
    try {
      const status = (await googleApi.getStatus()).data.data || {};
      const badge = document.getElementById("set-google-conn-badge");
      badge.className = "badge rounded-pill " + (status.connected ? "text-bg-success-subtle text-success-emphasis" : "text-bg-secondary-subtle text-secondary-emphasis");
      badge.textContent = status.connected ? "Connected" : "Not Connected";
    } catch {}
  }
  document.getElementById("set-google-save").addEventListener("click", async () => {
    try {
      await settingsApi.update("google", { accountId: document.getElementById("set-google-accountid").value, locationId: document.getElementById("set-google-locationid").value });
      RMS.ui.toast.success("Google settings saved successfully");
    } catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to save"); }
  });
  document.getElementById("set-google-test").addEventListener("click", async () => {
    try {
      const res = await settingsApi.testConnection("google");
      const result = res.data.data;
      (result.success ? RMS.ui.toast.success : RMS.ui.toast.error)(result.message);
    } catch { RMS.ui.toast.error("Connection test failed"); }
  });

  // ── OpenAI section ────────────────────────────────────────────────────────
  function setAiProvider(provider) {
    document.querySelectorAll(".rms-ai-provider-btn").forEach(b => b.classList.toggle("btn-primary", b.getAttribute("data-provider") === provider));
    document.querySelectorAll(".rms-ai-provider-btn").forEach(b => b.classList.toggle("btn-outline-secondary", b.getAttribute("data-provider") !== provider));
    document.getElementById("set-openai-fields").classList.toggle("d-none", provider === "nvidia_nim");
    document.getElementById("set-nim-fields").classList.toggle("d-none", provider !== "nvidia_nim");
  }
  document.querySelectorAll(".rms-ai-provider-btn").forEach(btn => btn.addEventListener("click", () => setAiProvider(btn.getAttribute("data-provider"))));
  document.querySelectorAll("[data-toggle-pwd]").forEach(btn => btn.addEventListener("click", () => {
    const input = document.getElementById(btn.getAttribute("data-toggle-pwd"));
    input.type = input.type === "password" ? "text" : "password";
  }));
  document.getElementById("set-ai-temperature").addEventListener("input", (e) => document.getElementById("set-ai-temp-value").textContent = e.target.value);

  function loadOpenAiSection() {
    const o = allSettings.openai || {};
    setAiProvider(o.provider || "openai");
    document.getElementById("set-openai-apikey").placeholder = o.apiKey ? "sk-***masked*** (configured)" : "sk-proj-…";
    document.getElementById("set-openai-model").value = o.model || "gpt-4o-mini";
    document.getElementById("set-nim-apikey").placeholder = o.nimApiKey ? "nvapi-***masked***" : "nvapi-…";
    document.getElementById("set-nim-model").value = o.nimModel || "nvidia/llama-3.3-nemotron-super-49b-v1";
    document.getElementById("set-ai-tone").value = o.defaultTone || "professional";
    document.getElementById("set-ai-temperature").value = o.temperature || "0.7";
    document.getElementById("set-ai-temp-value").textContent = o.temperature || "0.7";
    document.getElementById("set-ai-maxtokens").value = o.maxTokens || "400";
    document.getElementById("set-ai-autoreply").checked = o.autoReply === "true" || o.autoReply === true;
  }
  document.getElementById("set-openai-save").addEventListener("click", async () => {
    const provider = document.querySelector(".rms-ai-provider-btn.btn-primary").getAttribute("data-provider");
    try {
      await settingsApi.update("openai", {
        provider,
        apiKey: document.getElementById("set-openai-apikey").value,
        model: document.getElementById("set-openai-model").value,
        nimApiKey: document.getElementById("set-nim-apikey").value,
        nimModel: document.getElementById("set-nim-model").value,
        temperature: document.getElementById("set-ai-temperature").value,
        maxTokens: document.getElementById("set-ai-maxtokens").value,
        defaultTone: document.getElementById("set-ai-tone").value,
        autoReply: String(document.getElementById("set-ai-autoreply").checked),
      });
      RMS.ui.toast.success("AI settings saved");
    } catch { RMS.ui.toast.error("Failed to save AI settings"); }
  });

  // ── Business section ──────────────────────────────────────────────────────
  function renderAmenities() {
    document.getElementById("biz-amenities-grid").innerHTML = AMENITIES.map(([key, label, icon]) => `
      <div class="col-6 col-sm-3"><button type="button" class="btn ${amenities[key] ? "btn-primary" : "btn-outline-secondary"} w-100 h-100 py-2 rms-amenity-btn" data-key="${key}">
        <i class="bi ${icon} d-block mb-1"></i><span style="font-size:.7rem">${label}</span>
      </button></div>`).join("");
    document.querySelectorAll(".rms-amenity-btn").forEach(btn => btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-key");
      amenities[key] = !amenities[key];
      renderAmenities();
    }));
  }
  function renderLanguages() {
    document.getElementById("biz-languages-list").innerHTML = languages.map(lang => `
      <span class="badge text-bg-primary-subtle text-primary-emphasis d-inline-flex align-items-center gap-1">${escapeHtml(lang)}<button type="button" class="btn-close btn-close-sm rms-lang-remove" data-lang="${escapeHtml(lang)}" style="font-size:.55rem"></button></span>`).join("");
    document.querySelectorAll(".rms-lang-remove").forEach(btn => btn.addEventListener("click", () => {
      languages = languages.filter(l => l !== btn.getAttribute("data-lang"));
      renderLanguages();
    }));
  }
  document.getElementById("biz-language-add").addEventListener("click", () => {
    const input = document.getElementById("biz-language-input");
    const lang = input.value.trim();
    if (lang && !languages.includes(lang)) languages.push(lang);
    input.value = "";
    renderLanguages();
  });
  document.getElementById("biz-language-input").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); document.getElementById("biz-language-add").click(); } });

  function parseJsonField(raw, fallback) {
    try {
      if (typeof raw === "string") return JSON.parse(raw);
      if (raw && typeof raw === "object") return raw;
    } catch {}
    return fallback;
  }

  function loadBusinessSection() {
    const b = allSettings.business || {};
    amenities = parseJsonField(b.amenities, {});
    languages = parseJsonField(b.languages, ["English"]);
    renderAmenities();
    renderLanguages();
    document.getElementById("biz-name").value = b.name || "";
    document.getElementById("biz-propertytype").value = b.propertyType || "hotel";
    document.querySelectorAll("#biz-starrating button").forEach(btn => btn.classList.toggle("btn-warning", btn.getAttribute("data-star") === String(b.starRating)));
    document.getElementById("biz-tagline").value = b.tagline || "";
    document.getElementById("biz-yearestablished").value = b.yearEstablished || "";
    document.getElementById("biz-totalrooms").value = b.totalRooms || "";
    document.getElementById("biz-address").value = b.address || "";
    document.getElementById("biz-city").value = b.city || "";
    document.getElementById("biz-state").value = b.state || "";
    document.getElementById("biz-country").value = b.country || "";
    document.getElementById("biz-postalcode").value = b.postalCode || "";
    document.getElementById("biz-phone").value = b.phone || "";
    document.getElementById("biz-email").value = b.email || "";
    document.getElementById("biz-website").value = b.website || "";
    document.getElementById("biz-checkin").value = b.checkIn || "14:00";
    document.getElementById("biz-checkout").value = b.checkOut || "12:00";
    document.getElementById("biz-description").value = b.description || "";
    document.getElementById("biz-uniquepoints").value = b.uniquePoints || "";
    document.getElementById("biz-awards").value = b.awards || "";
    document.getElementById("biz-managername").value = b.managerName || "";
    document.getElementById("biz-managertitle").value = b.managerTitle || "General Manager";
    document.getElementById("biz-aiinstructions").value = b.aiInstructions || "";
  }
  let selectedStarRating = "";
  document.querySelectorAll("#biz-starrating button").forEach(btn => btn.addEventListener("click", () => {
    const star = btn.getAttribute("data-star");
    selectedStarRating = selectedStarRating === star ? "" : star;
    document.querySelectorAll("#biz-starrating button").forEach(b => b.classList.toggle("btn-warning", b.getAttribute("data-star") === selectedStarRating));
  }));

  document.getElementById("set-business-save").addEventListener("click", async () => {
    try {
      await settingsApi.update("business", {
        name: document.getElementById("biz-name").value,
        propertyType: document.getElementById("biz-propertytype").value,
        starRating: selectedStarRating,
        tagline: document.getElementById("biz-tagline").value,
        yearEstablished: document.getElementById("biz-yearestablished").value,
        totalRooms: document.getElementById("biz-totalrooms").value,
        address: document.getElementById("biz-address").value,
        city: document.getElementById("biz-city").value,
        state: document.getElementById("biz-state").value,
        country: document.getElementById("biz-country").value,
        postalCode: document.getElementById("biz-postalcode").value,
        phone: document.getElementById("biz-phone").value,
        email: document.getElementById("biz-email").value,
        website: document.getElementById("biz-website").value,
        checkIn: document.getElementById("biz-checkin").value,
        checkOut: document.getElementById("biz-checkout").value,
        description: document.getElementById("biz-description").value,
        uniquePoints: document.getElementById("biz-uniquepoints").value,
        awards: document.getElementById("biz-awards").value,
        managerName: document.getElementById("biz-managername").value,
        managerTitle: document.getElementById("biz-managertitle").value,
        aiInstructions: document.getElementById("biz-aiinstructions").value,
        amenities: JSON.stringify(amenities),
        languages: JSON.stringify(languages),
      });
      RMS.ui.toast.success("Operator profile saved — AI replies will now use this information");
    } catch { RMS.ui.toast.error("Failed to save operator profile"); }
  });

  // ── QR Codes section ──────────────────────────────────────────────────────
  let loadedQr = false;
  async function loadQrCodes() {
    loadedQr = true;
    const list = document.getElementById("qr-list");
    list.innerHTML = `<div class="col-12"><div class="rms-skeleton" style="height:200px"></div></div>`;
    const placeId = (allSettings.google && allSettings.google.placeId) || "";
    if (placeId) {
      const suggestedUrl = `https://search.google.com/local/writereview?placeid=${placeId}`;
      const channelSel = document.getElementById("qr-new-channel");
      if (channelSel.value === "google" && !document.getElementById("qr-new-url").value) document.getElementById("qr-new-url").value = suggestedUrl;
    }
    try {
      const res = await reviewQrApi.list();
      const codes = res.data.data || [];
      if (codes.length === 0) {
        list.innerHTML = `<div class="col-12 text-center text-body-secondary small py-4">No QR codes yet — add your first review link above.</div>`;
        return;
      }
      list.innerHTML = codes.map(c => `
        <div class="col-sm-6 col-lg-4"><div class="card h-100"><div class="card-body d-flex flex-column align-items-center gap-2">
          <div class="w-100 d-flex align-items-start justify-content-between">
            <div><div class="small fw-semibold">${escapeHtml(c.label)} ${c.auto ? '<span class="badge text-bg-success-subtle text-success-emphasis" style="font-size:.6rem"><i class="bi bi-shield-check"></i> Auto</span>' : ""}</div><div class="text-body-secondary small">${escapeHtml(c.channel)}</div></div>
            ${!c.auto ? `<button class="btn btn-sm btn-link text-danger rms-qr-delete" data-id="${c.id}"><i class="bi bi-trash"></i></button>` : ""}
          </div>
          <img class="rms-qr-img rounded border" style="width:160px;height:160px" data-url="${escapeHtml(c.url)}" alt="QR code">
          <p class="text-body-secondary text-center text-truncate w-100" style="font-size:.65rem">${escapeHtml(c.url)}</p>
          <div class="d-flex gap-2 w-100">
            <a class="btn btn-outline-secondary btn-sm flex-grow-1 rms-qr-download" data-label="${escapeHtml(c.label)}"><i class="bi bi-download me-1"></i>Download</a>
            <button class="btn btn-outline-secondary btn-sm flex-grow-1 rms-qr-copy" data-url="${escapeHtml(c.url)}"><i class="bi bi-clipboard me-1"></i>Copy Link</button>
          </div>
        </div></div></div>`).join("");

      list.querySelectorAll(".rms-qr-img").forEach(async (img) => {
        try {
          const dataUrl = await QRCode.toDataURL(img.getAttribute("data-url"), { width: 320, margin: 1 });
          img.src = dataUrl;
          const dlBtn = img.closest(".card-body").querySelector(".rms-qr-download");
          dlBtn.href = dataUrl;
          dlBtn.setAttribute("download", `${dlBtn.getAttribute("data-label").trim().replace(/\s+/g, "-").toLowerCase() || "review"}-qr.png`);
        } catch {}
      });
      list.querySelectorAll(".rms-qr-copy").forEach(btn => btn.addEventListener("click", () => { navigator.clipboard.writeText(btn.getAttribute("data-url")); RMS.ui.toast.success("Link copied"); }));
      list.querySelectorAll(".rms-qr-delete").forEach(btn => btn.addEventListener("click", async () => {
        try { await reviewQrApi.remove(btn.getAttribute("data-id")); RMS.ui.toast.success("QR code removed"); loadQrCodes(); }
        catch { RMS.ui.toast.error("Failed to remove"); }
      }));
    } catch {
      list.innerHTML = `<div class="col-12 text-center text-danger small py-4">Failed to load QR codes</div>`;
    }
  }
  document.getElementById("qr-new-channel").addEventListener("change", (e) => {
    const placeId = (allSettings.google && allSettings.google.placeId) || "";
    if (e.target.value === "google" && placeId && !document.getElementById("qr-new-url").value) {
      document.getElementById("qr-new-url").value = `https://search.google.com/local/writereview?placeid=${placeId}`;
    }
  });
  document.getElementById("qr-new-add").addEventListener("click", async () => {
    const label = document.getElementById("qr-new-label").value.trim();
    const url = document.getElementById("qr-new-url").value.trim();
    if (!label || !url) return;
    try {
      await reviewQrApi.create({ label, channel: document.getElementById("qr-new-channel").value, url });
      RMS.ui.toast.success("QR code saved");
      document.getElementById("qr-new-label").value = "";
      document.getElementById("qr-new-url").value = "";
      loadQrCodes();
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to save — check the URL is valid");
    }
  });

  // ── Init ──────────────────────────────────────────────────────────────────
  async function init() {
    loadIntegration();
    try {
      allSettings = (await settingsApi.get()).data.data || {};
    } catch {
      allSettings = {};
    }
    loadGoogleSection();
    loadOpenAiSection();
    loadBusinessSection();
  }

  init();
})();
