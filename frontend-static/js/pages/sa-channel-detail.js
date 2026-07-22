(function () {
  const { escapeHtml, debounce } = RMS.format;
  const { superAdminApi, superAdminGoogleApi } = RMS.api;
  const { defs, byKey, statusOf, statusBadgeHtml, connectionListId, openPropertyModal } = RMS.channels;

  const params = new URLSearchParams(location.search);
  const channelKey = params.get("channel");
  const tenantId = params.get("tenantId") || "";
  const channel = byKey(channelKey);
  let tenants = [];

  document.getElementById("chd-channel-switch").innerHTML = defs().map(c => `<option value="${c.key}" ${c.key === channelKey ? "selected" : ""}>${c.logo} ${escapeHtml(c.label)}</option>`).join("");
  document.getElementById("chd-channel-switch").addEventListener("change", (e) => {
    const qs = tenantId ? `?channel=${e.target.value}&tenantId=${tenantId}` : `?channel=${e.target.value}`;
    location.href = `/superadmin/channel-detail.html${qs}`;
  });

  async function loadTenants() {
    try { tenants = (await superAdminApi.getTenants({ limit: 500 })).data.data.tenants || []; } catch { tenants = []; }
  }

  function renderComingSoon() {
    document.getElementById("chd-body").innerHTML = `<div class="border border-2 border-dashed rounded-4 p-4">
      <p class="fw-semibold mb-1">${escapeHtml(channel.label)} isn't available yet.</p>
      <p class="text-body-secondary small mb-0">${escapeHtml(channel.note || "This channel has no backend integration module yet.")}</p>
    </div>`;
  }

  async function renderGoogle() {
    document.getElementById("chd-body").innerHTML = `
      <div class="d-flex align-items-center justify-content-between mb-2">
        <p class="text-body-secondary small mb-0 flex-grow-1">Google connects per-tenant through the tenant's own Google account (real OAuth, done by that tenant's Owner/Admin from their own Settings page) — Super Admin sets which listing (Place ID) it should match.</p>
        <button class="btn btn-danger btn-sm flex-shrink-0 ms-3" id="chd-google-add"><i class="bi bi-plus-lg me-1"></i>Add Property</button>
      </div>
      <div class="card"><div class="table-responsive"><table class="table table-hover align-middle mb-0">
        <thead class="table-light small text-uppercase text-body-secondary"><tr><th>Tenant</th><th>Status</th><th>Place ID</th><th>Google Account</th><th>Location</th></tr></thead>
        <tbody id="chd-google-tbody"></tbody>
      </table></div></div>`;
    let all = [];
    try {
      all = (await superAdminGoogleApi.getConnections()).data.data || [];
      const rows = tenantId ? all.filter(r => r.businessId === tenantId) : all;
      document.getElementById("chd-google-tbody").innerHTML = rows.length ? rows.map(r => `<tr>
        <td class="fw-medium small">${escapeHtml(r.businessName)}</td>
        <td>${r.isConnected ? '<span class="badge text-bg-success-subtle text-success-emphasis"><i class="bi bi-wifi me-1"></i>Connected</span>' : '<span class="badge text-bg-secondary-subtle text-secondary-emphasis"><i class="bi bi-wifi-off me-1"></i>Not Connected</span>'}</td>
        <td class="small font-monospace">${escapeHtml(r.placeId || "-")}</td>
        <td class="small">${escapeHtml(r.accountName || "-")}</td>
        <td class="small">${escapeHtml(r.locationName || "-")}</td>
      </tr>`).join("") : `<tr><td colspan="5" class="text-center text-body-secondary py-4">No tenants found</td></tr>`;
    } catch {
      document.getElementById("chd-google-tbody").innerHTML = `<tr><td colspan="5" class="text-center text-danger py-4">Failed to load connections</td></tr>`;
    }

    document.getElementById("chd-google-add").addEventListener("click", async () => {
      let selTenantId = tenantId;
      if (!selTenantId) {
        selTenantId = await promptSelectTenant();
        if (!selTenantId) return;
      }
      // Pre-fill with whatever Place ID this tenant already has on file
      // (from the connections list just loaded) instead of always asking blank.
      const existing = all.find(r => r.businessId === selTenantId);
      const placeId = prompt("Paste the Google Place ID for this tenant:", existing && existing.placeId ? existing.placeId : "");
      if (!placeId) return;
      try {
        await superAdminApi.updateTenant(selTenantId, { placeId: placeId.trim() });
        RMS.ui.toast.success("Google Place ID saved — the tenant's Owner/Admin can now connect their Google account from Settings → Google Integration.");
        renderGoogle();
      } catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to save Place ID"); }
    });
  }

  function promptSelectTenant() {
    return new Promise((resolve) => {
      const modalEl = document.createElement("div");
      modalEl.className = "modal fade";
      modalEl.innerHTML = `<div class="modal-dialog modal-dialog-centered"><div class="modal-content">
        <div class="modal-header"><h5 class="modal-title">Select Property</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body"><select class="form-select" id="chd-select-tenant"><option value="">Select a property…</option>${tenants.map(t => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join("")}</select></div>
        <div class="modal-footer"><button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button class="btn btn-primary" id="chd-select-continue">Continue</button></div>
      </div></div>`;
      document.body.appendChild(modalEl);
      const bsModal = new bootstrap.Modal(modalEl);
      let resolved = false;
      document.getElementById("chd-select-continue").addEventListener("click", () => {
        const val = document.getElementById("chd-select-tenant").value;
        if (!val) return;
        resolved = true;
        bsModal.hide();
        resolve(val);
      });
      modalEl.addEventListener("hidden.bs.modal", () => { modalEl.remove(); if (!resolved) resolve(null); });
      bsModal.show();
    });
  }

  async function renderAvailable() {
    document.getElementById("chd-body").innerHTML = `
      <div class="d-flex align-items-center justify-content-between mb-1">
        <p class="fw-semibold small mb-0">${tenantId ? `Property Mapping — ${escapeHtml(channel.label)}` : `All ${escapeHtml(channel.label)} Properties — Every Tenant`}</p>
        <button class="btn btn-danger btn-sm" id="chd-add-property"><i class="bi bi-plus-lg me-1"></i>Add Property</button>
      </div>
      ${channel.note ? `<p class="text-body-secondary small">${escapeHtml(channel.note)}</p>` : ""}
      <div class="card"><div class="table-responsive"><table class="table table-hover align-middle mb-0">
        <thead class="table-light small text-uppercase text-body-secondary"><tr>${tenantId ? "" : "<th>Tenant</th>"}<th>OTA ${escapeHtml(channel.idLabel)}</th><th>Property Name</th><th>Status</th><th>Reviews</th><th>Last Sync</th><th>Actions</th></tr></thead>
        <tbody id="chd-tbody"></tbody>
      </table></div></div>`;

    document.getElementById("chd-add-property").addEventListener("click", async () => {
      let selTenantId = tenantId;
      if (!selTenantId) { selTenantId = await promptSelectTenant(); if (!selTenantId) return; }
      const form = await openPropertyModal(channel, `Add ${channel.label} Property`, {});
      if (!form) return;
      try {
        const { [channel.idField]: idVal, ...extra } = form;
        const payload = { tenantId: selTenantId, [channel.idField]: idVal };
        Object.entries(extra).forEach(([k, v]) => { if (v) payload[k] = v; });
        const res = await channel.adapter.createProperty(payload);
        RMS.ui.toast.success((res.data && res.data.message) || "Property added");
        loadConnections();
      } catch (err) { RMS.ui.toast.error((err.response && err.response.data && (err.response.data.error || err.response.data.message)) || "Failed to add property"); }
    });

    await loadConnections();
  }

  async function loadConnections() {
    const tbody = document.getElementById("chd-tbody");
    tbody.innerHTML = `<tr><td colspan="7" class="text-center text-body-secondary py-4">Loading…</td></tr>`;
    try {
      const all = (await channel.adapter.getConnections()).data.data || [];
      const rows = tenantId ? all.filter(c => c.businessId === tenantId) : all;
      const colspan = tenantId ? 6 : 7;
      tbody.innerHTML = rows.length ? rows.map(c => `
        <tr>
          ${tenantId ? "" : `<td class="fw-medium small">${escapeHtml(c.businessName)}</td>`}
          <td class="small font-monospace">${escapeHtml(connectionListId(c))}</td>
          <td class="small">${escapeHtml(c.propertyName || "-")}</td>
          <td>${statusBadgeHtml(statusOf([c]))}</td>
          <td class="small">${c.reviewCount}</td>
          <td class="small text-body-secondary">${c.lastSyncAt ? new Date(c.lastSyncAt).toLocaleString() : "Never"}</td>
          <td>
            <button class="btn btn-sm btn-link rms-ch-test" data-id="${c.id}" title="Test connection"><i class="bi bi-plug"></i></button>
            <button class="btn btn-sm btn-link rms-ch-sync" data-id="${c.id}" title="Sync now"><i class="bi bi-arrow-clockwise"></i></button>
            <button class="btn btn-sm btn-link rms-ch-edit" data-id="${c.id}" title="Edit"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-sm btn-link ${c.apiEnabled ? "text-success" : ""} rms-ch-toggle" data-id="${c.id}" data-enabled="${c.apiEnabled}" title="${c.apiEnabled ? "Deactivate" : "Activate"}"><i class="bi bi-power"></i></button>
            ${channel.adapter.certificationCheck ? `<button class="btn btn-sm btn-link rms-ch-cert" data-id="${c.id}" title="Run certification check"><i class="bi bi-shield-check"></i></button>` : ""}
            <button class="btn btn-sm btn-link rms-ch-logs" data-id="${c.id}" title="Logs"><i class="bi bi-file-text"></i></button>
            <button class="btn btn-sm btn-link text-danger rms-ch-delete" data-id="${c.id}" data-name="${escapeHtml(c.propertyName || connectionListId(c))}" title="Disconnect"><i class="bi bi-trash"></i></button>
          </td>
        </tr>`).join("") : `<tr><td colspan="${colspan}" class="text-center text-body-secondary py-4">No ${escapeHtml(channel.label)} properties connected ${tenantId ? "for this tenant" : ""} yet</td></tr>`;
      wireRowEvents(rows);
    } catch {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center text-danger py-4">Failed to load connections</td></tr>`;
    }
  }

  function wireRowEvents(rows) {
    const byId = Object.fromEntries(rows.map(r => [r.id, r]));
    document.querySelectorAll(".rms-ch-test").forEach(btn => btn.addEventListener("click", async () => {
      try {
        const res = await channel.adapter.testConnection(btn.getAttribute("data-id"));
        (res.data.success ? RMS.ui.toast.success : RMS.ui.toast.error)(res.data.message || (res.data.success ? "Connection OK" : "Connection failed"));
      } catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Test connection failed"); }
    }));
    document.querySelectorAll(".rms-ch-sync").forEach(btn => btn.addEventListener("click", async () => {
      try { await channel.adapter.forceSync(btn.getAttribute("data-id")); RMS.ui.toast.info("Sync queued — check Logs for progress and results."); loadConnections(); }
      catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to queue sync"); }
    }));
    document.querySelectorAll(".rms-ch-toggle").forEach(btn => btn.addEventListener("click", async () => {
      const enabled = btn.getAttribute("data-enabled") === "true";
      try {
        if (enabled) await channel.adapter.disable(btn.getAttribute("data-id")); else await channel.adapter.enable(btn.getAttribute("data-id"));
        RMS.ui.toast.success("Updated");
        loadConnections();
      } catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to update"); }
    }));
    document.querySelectorAll(".rms-ch-edit").forEach(btn => btn.addEventListener("click", async () => {
      const c = byId[btn.getAttribute("data-id")];
      const initial = { [channel.idField]: connectionListId(c) };
      channel.extraFields.filter(f => f.type !== "password" && f.key !== "username").forEach(f => { initial[f.key] = c[f.key] || ""; });
      const form = await openPropertyModal(channel, `Edit ${channel.label} Property`, initial);
      if (!form) return;
      try {
        const { [channel.idField]: idVal, ...extra } = form;
        const payload = { [channel.idField]: idVal };
        Object.entries(extra).forEach(([k, v]) => { if (v) payload[k] = v; });
        await channel.adapter.updateProperty(c.id, payload);
        RMS.ui.toast.success("Property updated");
        loadConnections();
      } catch (err) { RMS.ui.toast.error((err.response && err.response.data && (err.response.data.error || err.response.data.message)) || "Failed to update property"); }
    }));
    document.querySelectorAll(".rms-ch-cert").forEach(btn => btn.addEventListener("click", async () => {
      try {
        const res = await channel.adapter.certificationCheck(btn.getAttribute("data-id"));
        RMS.ui.toast.info("Certification check complete — see console for details");
        console.log("Airbnb certification result:", res.data.data);
      } catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Certification check failed"); }
    }));
    document.querySelectorAll(".rms-ch-logs").forEach(btn => btn.addEventListener("click", () => showLogs(byId[btn.getAttribute("data-id")])));
    document.querySelectorAll(".rms-ch-delete").forEach(btn => btn.addEventListener("click", async () => {
      const ok = await RMS.ui.confirm(`Are you sure you want to disconnect ${btn.getAttribute("data-name")} from ${channel.label}? This stops synchronization but preserves historical reviews.`, { title: "Disconnect Property", confirmLabel: "Disconnect", danger: true });
      if (!ok) return;
      try { await channel.adapter.deleteProperty(btn.getAttribute("data-id")); RMS.ui.toast.success("Property disconnected"); loadConnections(); }
      catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to disconnect"); }
    }));
  }

  async function showLogs(connection) {
    const modalEl = document.createElement("div");
    modalEl.className = "modal fade";
    modalEl.innerHTML = `<div class="modal-dialog modal-dialog-centered modal-lg"><div class="modal-content">
      <div class="modal-header"><h5 class="modal-title">${escapeHtml(channel.label)} — Sync Logs · ${escapeHtml(connection.propertyName || connectionListId(connection))}</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body"><div class="table-responsive"><table class="table table-sm mb-0">
        <thead class="small text-uppercase text-body-secondary"><tr><th>Date</th><th>Status</th><th>Result</th><th>Exec Time</th></tr></thead>
        <tbody id="chd-logs-tbody"><tr><td colspan="4" class="text-center text-body-secondary py-3">Loading…</td></tr></tbody>
      </table></div></div>
    </div></div>`;
    document.body.appendChild(modalEl);
    const bsModal = new bootstrap.Modal(modalEl);
    modalEl.addEventListener("hidden.bs.modal", () => modalEl.remove());
    bsModal.show();
    try {
      const logs = (await channel.adapter.getLogs(connection.id)).data.data || [];
      document.getElementById("chd-logs-tbody").innerHTML = logs.length ? logs.map(l => {
        const execMs = l.completedAt ? new Date(l.completedAt).getTime() - new Date(l.startedAt).getTime() : null;
        const statusCls = l.status === "SUCCESS" ? "text-bg-success-subtle text-success-emphasis" : l.status === "FAILED" ? "text-bg-danger-subtle text-danger-emphasis" : "text-bg-warning-subtle text-warning-emphasis";
        return `<tr>
          <td class="small text-body-secondary">${new Date(l.startedAt).toLocaleString()}</td>
          <td><span class="badge ${statusCls}">${escapeHtml(l.status)}</span></td>
          <td class="small">${l.status === "FAILED" ? escapeHtml(l.errorMessage || "Failed") : `${l.newReviews} new / ${l.reviewsFetched} fetched`}</td>
          <td class="small text-body-secondary">${execMs !== null ? (execMs / 1000).toFixed(1) + "s" : "-"}</td>
        </tr>`;
      }).join("") : `<tr><td colspan="4" class="text-center text-body-secondary py-3">No logs found</td></tr>`;
    } catch {
      document.getElementById("chd-logs-tbody").innerHTML = `<tr><td colspan="4" class="text-center text-danger py-3">Failed to load logs</td></tr>`;
    }
  }

  async function init() {
    if (!channel) {
      document.getElementById("chd-body").innerHTML = `<div class="border border-2 border-dashed rounded-4 p-4 text-center text-body-secondary">Unknown channel "${escapeHtml(channelKey || "")}".</div>`;
      return;
    }
    document.getElementById("chd-title").textContent = `${channel.logo} ${channel.label} Properties`;
    document.getElementById("chd-subtitle").textContent = `Every property connected to ${channel.label} across all tenants. Use Add Property to connect a new one for any tenant.`;
    await loadTenants();
    if (channel.mode === "comingSoon") renderComingSoon();
    else if (channel.mode === "oauth") { if (channel.key === "google") renderGoogle(); else renderComingSoon(); }
    else renderAvailable();
  }
  init();
})();
