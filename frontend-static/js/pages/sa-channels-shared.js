// Shared channel registry + helpers for the Channels/Channel-detail/Property
// Dashboard pages — port of frontend/src/lib/channelRegistry.ts +
// components/channels/shared.tsx, trimmed to what the static port needs.
(function () {
  const { escapeHtml } = RMS.format;

  function channelDefs() {
    const api = RMS.api;
    return [
      { key: "booking", label: "Booking.com", logo: "🅱️", mode: "available", idField: "hotelId", idLabel: "Hotel ID", apiVersion: "Connectivity XML / Token API",
        extraFields: [{ key: "username", label: "Machine Account Username", type: "text" }, { key: "password", label: "Machine Account Password", type: "password" }],
        adapter: api.superAdminBookingApi, note: "Optional per-property machine account — only needed if this property has its own dedicated Booking.com account instead of the shared platform account." },
      { key: "expedia", label: "Expedia", logo: "🅴", mode: "available", idField: "propertyId", idLabel: "Property ID", apiVersion: "Rapid Supply GraphQL v3",
        extraFields: [], adapter: api.superAdminExpediaApi, note: "Auth uses the platform-wide Expedia Partner Central key/secret. Replies save locally only." },
      { key: "agoda", label: "Agoda", logo: "🅰️", mode: "available", idField: "propertyId", idLabel: "Property ID (Agoda's mhotel_id)", apiVersion: "Datafeeds getfeed (feed_id=12)",
        extraFields: [], adapter: api.superAdminAgodaApi, note: "Auth uses the platform-wide Agoda API key. Reviews are read-only; replies save locally only." },
      { key: "makemytrip", label: "MakeMyTrip", logo: "🅼", mode: "comingSoon", idField: "propertyId", idLabel: "Property ID", apiVersion: "-", extraFields: [] },
      { key: "goibibo", label: "Goibibo", logo: "🅖", mode: "comingSoon", idField: "propertyId", idLabel: "Property ID", apiVersion: "-", extraFields: [] },
      { key: "google", label: "Google Hotels", logo: "🅶", mode: "oauth", idField: "propertyId", idLabel: "Location ID", apiVersion: "Business Profile / Places API", extraFields: [],
        note: "Google connects per-tenant via OAuth, not a Tenant+ID form — set the Place ID here or from that tenant's own detail page." },
      { key: "ctrip", label: "Ctrip", logo: "🅒", mode: "comingSoon", idField: "propertyId", idLabel: "Property ID", apiVersion: "-", extraFields: [] },
      { key: "tripadvisor", label: "TripAdvisor", logo: "🅣", mode: "available", idField: "propertyId", idLabel: "Location ID", apiVersion: "Terra API (locations/{id}/reviews)",
        extraFields: [{ key: "reviewUrl", label: "Write-a-Review URL", type: "text" }], adapter: api.superAdminTripAdvisorApi,
        note: "Auth uses the platform-wide TripAdvisor Terra API key. Replies save locally only." },
      { key: "airbnb", label: "Airbnb", logo: "🅰", mode: "available", idField: "propertyId", idLabel: "Listing ID", apiVersion: "Partner Reviews API",
        extraFields: [{ key: "oauthToken", label: "OAuth Token (X-Airbnb-OAuth-Token)", type: "password" }], adapter: api.superAdminAirbnbApi,
        note: "Airbnb requires the listing owner's own OAuth token — no platform-wide fallback." },
      { key: "custom", label: "Custom OTA", logo: "🅧", mode: "comingSoon", idField: "propertyId", idLabel: "Property ID", apiVersion: "-", extraFields: [],
        note: "Onboarding a new OTA requires a backend module first." },
    ];
  }

  function channelByKey(key) { return channelDefs().find(c => c.key === key); }
  function connectionListId(c) { return c.bookingHotelId || c.propertyId || c.hotelId; }

  function statusOf(conns) {
    if (!conns || conns.length === 0) return "notConfigured";
    if (conns.some(c => c.apiEnabled && c.healthStatus === "healthy")) return "connected";
    if (conns.some(c => c.apiEnabled && c.healthStatus !== "error")) return "pending";
    return "disconnected";
  }

  const STATUS_META = {
    connected: { cls: "text-bg-success-subtle text-success-emphasis", icon: "bi-check-circle", label: "Connected" },
    pending: { cls: "text-bg-warning-subtle text-warning-emphasis", icon: "bi-clock", label: "Pending" },
    disconnected: { cls: "text-bg-danger-subtle text-danger-emphasis", icon: "bi-x-circle", label: "Disconnected" },
    notConfigured: { cls: "text-bg-secondary-subtle text-secondary-emphasis", icon: "bi-exclamation-circle", label: "Not Configured" },
  };
  function statusBadgeHtml(status) {
    const m = STATUS_META[status] || STATUS_META.notConfigured;
    return `<span class="badge rounded-pill ${m.cls}"><i class="bi ${m.icon} me-1"></i>${m.label}</span>`;
  }

  // Generic Add/Edit property modal, built dynamically from a channel def.
  // Returns a Promise<Record<string,string>|null> resolved on save/cancel.
  function openPropertyModal(channel, title, initial) {
    return new Promise((resolve) => {
      let modalEl = document.getElementById("rms-channel-property-modal");
      if (modalEl) modalEl.remove();
      modalEl = document.createElement("div");
      modalEl.className = "modal fade";
      modalEl.id = "rms-channel-property-modal";
      const searchHtml = channel.adapter && channel.adapter.search ? `
        <div class="mb-2 pb-2 border-bottom">
          <label class="form-label small">Search by name (fills ${escapeHtml(channel.idLabel)} below)</label>
          <div class="input-group"><input type="text" class="form-control" id="rms-cpm-search"><button class="btn btn-outline-secondary" id="rms-cpm-search-btn"><i class="bi bi-search"></i></button></div>
          <div class="list-group mt-1" id="rms-cpm-search-results"></div>
        </div>` : "";
      modalEl.innerHTML = `
        <div class="modal-dialog modal-dialog-centered"><div class="modal-content">
          <div class="modal-header"><h5 class="modal-title">${escapeHtml(title)}</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
          <div class="modal-body">
            ${searchHtml}
            <div class="mb-2"><label class="form-label small">${escapeHtml(channel.idLabel)}</label><input type="text" class="form-control" id="rms-cpm-idfield" value="${escapeHtml(initial[channel.idField] || "")}"></div>
            ${channel.extraFields.map(f => `<div class="mb-2"><label class="form-label small">${escapeHtml(f.label)}</label><input type="${f.type}" class="form-control" id="rms-cpm-field-${f.key}" value="${escapeHtml(initial[f.key] || "")}" ${f.type === "password" ? 'placeholder="Leave blank to keep current"' : ""}></div>`).join("")}
          </div>
          <div class="modal-footer"><button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button class="btn btn-primary" id="rms-cpm-save">Save</button></div>
        </div></div>`;
      document.body.appendChild(modalEl);
      const bsModal = new bootstrap.Modal(modalEl);

      if (channel.adapter && channel.adapter.search) {
        const runSearch = async () => {
          const q = document.getElementById("rms-cpm-search").value.trim();
          if (!q) return;
          try {
            const results = (await channel.adapter.search(q)).data.data || [];
            document.getElementById("rms-cpm-search-results").innerHTML = results.map((r, i) => `<button type="button" class="list-group-item list-group-item-action rms-cpm-pick" data-idx="${i}"><div class="small fw-medium">${escapeHtml(r.name)}</div>${r.subtitle ? `<div class="small text-body-secondary">${escapeHtml(r.subtitle)}</div>` : ""}</button>`).join("");
            document.querySelectorAll(".rms-cpm-pick").forEach(btn => btn.addEventListener("click", () => {
              document.getElementById("rms-cpm-idfield").value = results[+btn.getAttribute("data-idx")].id;
              document.getElementById("rms-cpm-search-results").innerHTML = "";
            }));
          } catch { RMS.ui.toast.error("Search failed"); }
        };
        document.getElementById("rms-cpm-search-btn").addEventListener("click", runSearch);
      }

      let resolved = false;
      document.getElementById("rms-cpm-save").addEventListener("click", () => {
        const idVal = document.getElementById("rms-cpm-idfield").value.trim();
        if (!idVal) { RMS.ui.toast.error(`${channel.idLabel} is required`); return; }
        const form = { [channel.idField]: idVal };
        channel.extraFields.forEach(f => { form[f.key] = document.getElementById(`rms-cpm-field-${f.key}`).value.trim(); });
        resolved = true;
        bsModal.hide();
        resolve(form);
      });
      modalEl.addEventListener("hidden.bs.modal", () => { modalEl.remove(); if (!resolved) resolve(null); });
      bsModal.show();
    });
  }

  window.RMS = window.RMS || {};
  window.RMS.channels = { defs: channelDefs, byKey: channelByKey, connectionListId, statusOf, statusBadgeHtml, openPropertyModal };
})();
