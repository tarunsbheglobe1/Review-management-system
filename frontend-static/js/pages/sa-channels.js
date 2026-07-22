(function () {
  const { escapeHtml, debounce } = RMS.format;
  const { superAdminApi, superAdminGoogleApi } = RMS.api;
  const { defs, statusOf, statusBadgeHtml, connectionListId, openPropertyModal } = RMS.channels;

  const params = new URLSearchParams(location.search);
  const view = params.get("view") === "mapping" ? "mapping" : "dashboard";
  let tenants = [];
  let connectionsByChannel = {};
  let googleConnections = [];
  let selectedTenantId = "";

  document.getElementById("chn-dashboard-view").classList.toggle("d-none", view !== "dashboard");
  document.getElementById("chn-mapping-view").classList.toggle("d-none", view !== "mapping");

  async function loadTenants() {
    try { tenants = (await superAdminApi.getTenants({ limit: 500 })).data.data.tenants || []; } catch { tenants = []; }
  }
  async function loadGoogleConnections() {
    try { googleConnections = (await superAdminGoogleApi.getConnections()).data.data || []; } catch { googleConnections = []; }
  }
  async function loadAllConnections() {
    const adapterChannels = defs().filter(c => c.adapter);
    await Promise.all(adapterChannels.map(async c => {
      try { connectionsByChannel[c.key] = (await c.adapter.getConnections()).data.data || []; } catch { connectionsByChannel[c.key] = []; }
    }));
  }

  // ── Channel Dashboard ──────────────────────────────────────────────────
  function renderDashboard(filter) {
    filter = (filter || "").toLowerCase();
    const googleCount = googleConnections.filter(g => g.isConnected).length;
    const rows = defs().filter(c => !filter || c.label.toLowerCase().includes(filter)).map(c => {
      if (c.key === "google") return { channel: c, count: googleCount, status: googleCount > 0 ? "connected" : "notConfigured", lastSync: null };
      const conns = connectionsByChannel[c.key] || [];
      const lastSync = conns.reduce((max, x) => (x.lastSyncAt && (!max || x.lastSyncAt > max) ? x.lastSyncAt : max), null);
      const status = c.mode === "comingSoon" || c.mode === "oauth" ? "notConfigured" : statusOf(conns);
      return { channel: c, count: conns.length, status, lastSync };
    });
    document.getElementById("chn-dashboard-tbody").innerHTML = rows.map(r => `
      <tr class="rms-channel-row" data-key="${r.channel.key}" style="cursor:pointer">
        <td class="fw-medium">${r.channel.logo} ${escapeHtml(r.channel.label)}</td>
        <td>${statusBadgeHtml(r.status)}</td>
        <td>${r.count}</td>
        <td class="small text-body-secondary">${r.lastSync ? new Date(r.lastSync).toLocaleString() : "Never"}</td>
        <td class="small text-body-secondary">${escapeHtml(r.channel.apiVersion)}</td>
        <td><a href="/superadmin/channel-detail.html?channel=${r.channel.key}" class="small text-decoration-none">View Properties <i class="bi bi-chevron-right"></i></a></td>
      </tr>`).join("");
    document.querySelectorAll(".rms-channel-row").forEach(tr => tr.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      location.href = `/superadmin/channel-detail.html?channel=${tr.getAttribute("data-key")}`;
    }));
  }

  document.getElementById("chn-filter") && document.getElementById("chn-filter").addEventListener("input", debounce((e) => renderDashboard(e.target.value), 200));

  // ── Property/Mapping view ──────────────────────────────────────────────
  function channelCountFor(tid) {
    return defs().filter(c => c.adapter).filter(c => (connectionsByChannel[c.key] || []).some(x => x.businessId === tid && x.apiEnabled)).length;
  }

  function renderTenantList(filter) {
    filter = (filter || "").toLowerCase();
    const filtered = tenants.filter(t => !filter || t.name.toLowerCase().includes(filter));
    document.getElementById("chn-tenant-tbody").innerHTML = filtered.length ? filtered.map(t => `
      <tr class="rms-tenant-row" data-id="${t.id}" style="cursor:pointer">
        <td class="fw-medium">${escapeHtml(t.name)}</td>
        <td class="small">${channelCountFor(t.id)} / ${defs().filter(c => c.adapter).length} active</td>
        <td><span class="small text-decoration-none">View Channels <i class="bi bi-chevron-right"></i></span></td>
      </tr>`).join("") : `<tr><td colspan="3" class="text-center text-body-secondary py-4">No properties found</td></tr>`;
    document.querySelectorAll(".rms-tenant-row").forEach(tr => tr.addEventListener("click", () => selectTenant(tr.getAttribute("data-id"))));
  }
  document.getElementById("chn-tenant-filter") && document.getElementById("chn-tenant-filter").addEventListener("input", debounce((e) => renderTenantList(e.target.value), 200));

  function selectTenant(id) {
    selectedTenantId = id;
    document.getElementById("chn-mapping-tenant-list").classList.add("d-none");
    document.getElementById("chn-mapping-tenant-detail").classList.remove("d-none");
    const t = tenants.find(x => x.id === id);
    document.getElementById("chn-tenant-detail-title").textContent = `${(t && t.name) || "Property"} — Connected Channels`;
    renderTenantChannels();
  }
  document.getElementById("chn-back-to-properties") && document.getElementById("chn-back-to-properties").addEventListener("click", () => {
    document.getElementById("chn-mapping-tenant-detail").classList.add("d-none");
    document.getElementById("chn-mapping-tenant-list").classList.remove("d-none");
    selectedTenantId = "";
  });

  function renderTenantChannels() {
    const grid = document.getElementById("chn-tenant-channels-grid");
    const googleRow = googleConnections.find(g => g.businessId === selectedTenantId);
    const cards = [];
    if (googleRow && (googleRow.isConnected || googleRow.placeId)) {
      cards.push(`<div class="col-sm-6 col-lg-4"><div class="card h-100"><div class="card-body">
        <div class="d-flex align-items-center justify-content-between mb-2"><span class="fw-semibold small">🅶 Google</span><a href="/superadmin/channel-detail.html?channel=google" class="small">Manage</a></div>
        <div class="d-flex align-items-center justify-content-between p-2 bg-body-tertiary rounded-3">
          <span class="small text-truncate">${escapeHtml(googleRow.isConnected ? (googleRow.accountName || googleRow.locationName || "Connected") : `Place ID: ${googleRow.placeId}`)}</span>
          ${googleRow.isConnected
            ? '<span class="badge text-bg-success-subtle text-success-emphasis"><i class="bi bi-wifi me-1"></i>Connected</span>'
            : '<span class="badge text-bg-warning-subtle text-warning-emphasis"><i class="bi bi-clock me-1"></i>Awaiting tenant connection</span>'}
        </div>
      </div></div></div>`);
    }
    const adapterChannels = defs().filter(c => c.adapter);
    let anyConnected = !!(googleRow && (googleRow.isConnected || googleRow.placeId));
    adapterChannels.forEach(c => {
      const conns = (connectionsByChannel[c.key] || []).filter(x => x.businessId === selectedTenantId);
      if (conns.length === 0) return;
      anyConnected = true;
      cards.push(`<div class="col-sm-6 col-lg-4"><div class="card h-100"><div class="card-body">
        <div class="d-flex align-items-center justify-content-between mb-2"><span class="fw-semibold small">${c.logo} ${escapeHtml(c.label)}</span><a href="/superadmin/channel-detail.html?channel=${c.key}&tenantId=${selectedTenantId}" class="small">Manage</a></div>
        ${conns.map(conn => `<div class="d-flex align-items-center justify-content-between p-2 bg-body-tertiary rounded-3 mb-1">
          <div class="min-w-0"><div class="small font-monospace text-truncate">${escapeHtml(connectionListId(conn))}</div><div class="text-body-secondary small text-truncate">${escapeHtml(conn.propertyName || "-")}</div></div>
          ${statusBadgeHtml(statusOf([conn]))}
        </div>`).join("")}
      </div></div></div>`);
    });
    if (!anyConnected) cards.push(`<div class="col-12 text-center text-body-secondary py-5 border border-2 border-dashed rounded-4">No channels connected yet for this property. Use Add New Channel above to connect one.</div>`);
    grid.innerHTML = cards.join("");
  }

  document.getElementById("chn-add-channel") && document.getElementById("chn-add-channel").addEventListener("click", async () => {
    const adapterChannels = defs().filter(c => c.adapter);
    const options = [`<option value="">Select a channel…</option>`, `<option value="google">🅶 Google</option>`, ...adapterChannels.map(c => `<option value="${c.key}">${c.logo} ${escapeHtml(c.label)}</option>`)].join("");
    const modalEl = document.createElement("div");
    modalEl.className = "modal fade";
    modalEl.innerHTML = `<div class="modal-dialog modal-dialog-centered"><div class="modal-content">
      <div class="modal-header"><h5 class="modal-title">Add New Channel</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body"><label class="form-label small">Channel</label><select class="form-select" id="chn-add-select">${options}</select></div>
      <div class="modal-footer"><button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button class="btn btn-primary" id="chn-add-continue">Continue</button></div>
    </div></div>`;
    document.body.appendChild(modalEl);
    const bsModal = new bootstrap.Modal(modalEl);
    modalEl.addEventListener("hidden.bs.modal", () => modalEl.remove());
    document.getElementById("chn-add-continue").addEventListener("click", async () => {
      const key = document.getElementById("chn-add-select").value;
      if (!key) return;
      bsModal.hide();
      if (key === "google") {
        // Pre-fill with whatever Place ID this tenant already has on file
        // (Business.placeId, already loaded with the tenant list) instead of
        // just bouncing the admin to another page.
        const t = tenants.find(x => x.id === selectedTenantId);
        const placeId = prompt("Paste the Google Place ID for this tenant:", (t && t.placeId) || "");
        if (!placeId) return;
        try {
          await superAdminApi.updateTenant(selectedTenantId, { placeId: placeId.trim() });
          if (t) t.placeId = placeId.trim();
          RMS.ui.toast.success("Google Place ID saved — the tenant's Owner/Admin can now connect their Google account from Settings → Google Integration.");
          await loadGoogleConnections();
          renderTenantChannels();
        } catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to save Place ID"); }
        return;
      }
      const channel = defs().find(c => c.key === key);
      const form = await openPropertyModal(channel, `Add ${channel.label} Property`, {});
      if (!form) return;
      try {
        const { [channel.idField]: idVal, ...extra } = form;
        const payload = { tenantId: selectedTenantId, [channel.idField]: idVal };
        Object.entries(extra).forEach(([k, v]) => { if (v) payload[k] = v; });
        const res = await channel.adapter.createProperty(payload);
        RMS.ui.toast.success((res.data && res.data.message) || "Property added");
        connectionsByChannel[channel.key] = (await channel.adapter.getConnections()).data.data || [];
        renderTenantChannels();
      } catch (err) { RMS.ui.toast.error((err.response && err.response.data && (err.response.data.error || err.response.data.message)) || "Failed to add property"); }
    });
    bsModal.show();
  });

  async function init() {
    await loadTenants();
    await loadGoogleConnections();
    await loadAllConnections();
    if (view === "dashboard") renderDashboard("");
    else renderTenantList("");
  }
  init();
})();
