(function () {
  const { escapeHtml, debounce } = RMS.format;
  const { superAdminApi } = RMS.api;

  const DEFAULT_MODULES = [
    ["reviews", "Reviews", true], ["ai_replies", "AI Replies", true], ["analytics", "Analytics", true],
    ["notifications", "Notifications", true], ["google_review", "Google Review", true], ["properties", "Multi-Property", false],
  ];
  const DEFAULT_LIMITS = { maxHotels: 1, maxUsers: 5, maxRooms: 100, maxBookings: 500, storageLimit: 5120, apiCallsLimit: 10000, maxAiTokens: 50000 };
  const LIMIT_LABELS = { maxHotels: "Max Hotels", maxUsers: "Max Users", maxRooms: "Max Rooms", maxBookings: "Max Bookings", storageLimit: "Storage Limit", apiCallsLimit: "API Calls Limit", maxAiTokens: "Max AI Tokens" };

  let step = 1;
  let placeId = "";
  const modules = DEFAULT_MODULES.map(([module, label, enabled]) => ({ module, label, enabled }));
  const limits = { ...DEFAULT_LIMITS };
  let createdTenant = null;
  let password = "";

  function renderModules() {
    document.getElementById("tn-modules").innerHTML = modules.map((m, i) => `
      <div class="col-6"><label class="d-flex align-items-center justify-content-between p-3 border rounded-3 ${m.enabled ? "border-primary bg-primary-subtle bg-opacity-10" : ""}" style="cursor:pointer">
        <span class="small fw-medium">${m.label}</span>
        <input type="checkbox" class="form-check-input rms-module-toggle" data-idx="${i}" ${m.enabled ? "checked" : ""}>
      </label></div>`).join("");
    document.querySelectorAll(".rms-module-toggle").forEach(cb => cb.addEventListener("change", () => {
      modules[+cb.getAttribute("data-idx")].enabled = cb.checked;
      renderModules();
    }));
  }
  renderModules();

  document.getElementById("tn-limits").innerHTML = Object.keys(limits).map(key => `
    <div class="col-md-6"><label class="form-label small">${LIMIT_LABELS[key]}</label><input type="number" min="0" class="form-control rms-limit-input" data-key="${key}" value="${limits[key]}"></div>`).join("");
  document.querySelectorAll(".rms-limit-input").forEach(el => el.addEventListener("input", () => { limits[el.getAttribute("data-key")] = Number(el.value); }));

  // Place search
  const searchInput = document.getElementById("tn-place-search");
  searchInput.addEventListener("input", debounce(async (e) => {
    const q = e.target.value.trim();
    const resultsEl = document.getElementById("tn-place-results");
    if (!q) { resultsEl.classList.add("d-none"); return; }
    try {
      const res = await superAdminApi.searchPlace(q);
      const results = res.data.data || [];
      resultsEl.innerHTML = results.map((p, i) => `<button type="button" class="list-group-item list-group-item-action rms-place-pick" data-idx="${i}"><div class="fw-medium small">${escapeHtml(p.mainText)}</div><div class="text-body-secondary small">${escapeHtml(p.secondaryText)}</div></button>`).join("");
      resultsEl.classList.toggle("d-none", results.length === 0);
      resultsEl.querySelectorAll(".rms-place-pick").forEach(btn => btn.addEventListener("click", async () => {
        const p = results[+btn.getAttribute("data-idx")];
        searchInput.value = p.mainText;
        resultsEl.classList.add("d-none");
        try {
          const details = (await superAdminApi.getPlaceDetails(p.placeId)).data.data;
          if (details.name) document.getElementById("tn-name").value = details.name;
          if (details.phone) document.getElementById("tn-phone").value = details.phone;
          if (details.website) document.getElementById("tn-website").value = details.website;
          if (details.address) document.getElementById("tn-address").value = details.address;
          if (details.city) document.getElementById("tn-city").value = details.city;
          if (details.state) document.getElementById("tn-state").value = details.state;
          if (details.country) document.getElementById("tn-country").value = details.country;
          placeId = details.placeId || p.placeId;
          document.getElementById("tn-place-confirmed").classList.remove("d-none");
          RMS.ui.toast.success("Company details auto-filled from Google");
        } catch { RMS.ui.toast.error("Could not fetch place details"); }
      }));
    } catch {
      RMS.ui.toast.error("Place search failed — set Google Places API Key in SuperAdmin Settings → Google");
    }
  }, 400));

  function updateStepBar() {
    document.querySelectorAll(".rms-step").forEach(el => {
      const s = +el.getAttribute("data-step");
      const circle = el.querySelector("div");
      circle.classList.toggle("border-primary", s === step);
      circle.classList.toggle("bg-primary", s < step);
      circle.classList.toggle("text-white", s < step);
    });
    for (let i = 1; i <= 5; i++) document.getElementById(`tn-step-${i}`).classList.toggle("d-none", i !== step);
    document.getElementById("tn-back").disabled = step === 1;
    document.getElementById("tn-back").classList.toggle("d-none", step === 5);
    document.getElementById("tn-next").classList.toggle("d-none", step >= 4);
    document.getElementById("tn-create").classList.toggle("d-none", step !== 4);
    document.getElementById("tn-nav-buttons").classList.toggle("d-none", step === 5);
  }
  updateStepBar();

  function canNext() {
    if (step === 1) return document.getElementById("tn-name").value.trim() && document.getElementById("tn-ownername").value.trim() && document.getElementById("tn-email").value.trim();
    return true;
  }

  document.getElementById("tn-back").addEventListener("click", () => { if (step > 1) { step--; updateStepBar(); } });
  document.getElementById("tn-next").addEventListener("click", () => {
    if (!canNext()) { RMS.ui.toast.error("Fill in required company info first"); return; }
    step++; updateStepBar();
  });

  document.getElementById("tn-create").addEventListener("click", async () => {
    password = document.getElementById("tn-password").value;
    if (password && password.length < 8) { RMS.ui.toast.error("Password must be at least 8 characters"); return; }
    const btn = document.getElementById("tn-create");
    btn.disabled = true;
    document.getElementById("tn-create-label").textContent = "Creating…";
    const openaiKey = document.getElementById("tn-openai-key").value;
    try {
      const payload = {
        companyName: document.getElementById("tn-name").value,
        ownerName: document.getElementById("tn-ownername").value,
        email: document.getElementById("tn-email").value,
        ...(password ? { password } : {}),
        phone: document.getElementById("tn-phone").value,
        website: document.getElementById("tn-website").value,
        address: document.getElementById("tn-address").value,
        city: document.getElementById("tn-city").value,
        state: document.getElementById("tn-state").value,
        country: document.getElementById("tn-country").value,
        gstNumber: document.getElementById("tn-gst").value,
        placeId,
        bookingHotelId: document.getElementById("tn-bookinghotelid").value,
        timezone: document.getElementById("tn-timezone").value,
        currency: document.getElementById("tn-currency").value,
        language: "en",
        plan: "trial",
        trialDays: 14,
        modules: modules.filter(m => m.enabled).map(m => m.module),
        ...limits,
        apis: openaiKey ? [{ provider: "openai", isEnabled: true, credentials: { apiKey: openaiKey } }] : [],
      };
      const res = await superAdminApi.createTenant(payload);
      createdTenant = res.data.data;
      document.getElementById("tn-created-info").innerHTML = `
        <div class="mb-2"><div class="text-body-secondary" style="font-size:.7rem">Business</div><div class="fw-medium">${escapeHtml((createdTenant.business && createdTenant.business.name) || "")}</div></div>
        <div class="mb-2"><div class="text-body-secondary" style="font-size:.7rem">Owner Email</div><div class="font-monospace small">${escapeHtml((createdTenant.owner && createdTenant.owner.email) || "")}</div></div>
        <div class="mb-2"><div class="text-body-secondary" style="font-size:.7rem">${password ? "Password" : "Temporary Password"}</div><div class="font-monospace small bg-warning-subtle text-warning-emphasis px-2 py-1 rounded border">${escapeHtml(createdTenant.generatedPassword || password || "")}</div></div>
        <div class="text-body-secondary" style="font-size:.7rem">⚠️ Share this password securely — it will not be shown again.</div>`;
      if (createdTenant.business && createdTenant.business.id) {
        document.getElementById("tn-view-tenant").href = `/superadmin/tenant-detail.html?id=${createdTenant.business.id}`;
        document.getElementById("tn-view-tenant").classList.remove("d-none");
      }
      step = 5;
      updateStepBar();
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to create tenant");
    } finally {
      btn.disabled = false;
      document.getElementById("tn-create-label").textContent = "Create Tenant";
    }
  });
})();
