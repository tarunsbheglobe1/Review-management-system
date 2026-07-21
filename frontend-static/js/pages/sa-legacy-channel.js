(function () {
  const { escapeHtml, debounce } = RMS.format;
  const cfg = window.LEGACY_CHANNEL_CONFIG;
  const adapter = RMS.api[cfg.apiModule];
  const { superAdminApi } = RMS.api;

  function connId(c) { return c.bookingHotelId || c.propertyId || c.hotelId; }

  function statusBadgeHtml(c) {
    if (!c.apiEnabled) return `<span class="badge text-bg-secondary-subtle text-secondary-emphasis"><i class="bi bi-x-circle me-1"></i>Inactive</span>`;
    if (c.healthStatus === "healthy") return `<span class="badge text-bg-success-subtle text-success-emphasis"><i class="bi bi-check-circle me-1"></i>Healthy</span>`;
    if (c.healthStatus === "error") return `<span class="badge text-bg-danger-subtle text-danger-emphasis"><i class="bi bi-x-circle me-1"></i>Connection Failed</span>`;
    if (c.healthStatus === "degraded") return `<span class="badge text-bg-warning-subtle text-warning-emphasis"><i class="bi bi-exclamation-circle me-1"></i>Degraded</span>`;
    return `<span class="badge text-bg-warning-subtle text-warning-emphasis"><i class="bi bi-clock me-1"></i>Pending</span>`;
  }

  // ── Tabs ─────────────────────────────────────────────────────────────────
  const loadedTabs = new Set(["connections"]);
  document.querySelectorAll("#lc-tabs button").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll("#lc-tabs button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const tab = btn.getAttribute("data-tab");
    ["connections", "properties", "reviews"].forEach(t => document.getElementById(`lc-tab-${t}`).classList.toggle("d-none", t !== tab));
    if (!loadedTabs.has(tab)) { loadedTabs.add(tab); if (tab === "properties") loadProperties(); if (tab === "reviews") loadReviews(); }
  }));

  // ── Connections tab ──────────────────────────────────────────────────────
  async function loadConnections() {
    const tbody = document.getElementById("lc-connections-tbody");
    const colspan = cfg.apiModule === "superAdminBookingApi" ? 8 : 7;
    tbody.innerHTML = `<tr><td colspan="${colspan}" class="text-center text-body-secondary py-4">Loading…</td></tr>`;
    try {
      const connections = (await adapter.getConnections()).data.data || [];
      tbody.innerHTML = connections.length ? connections.map(c => `
        <tr data-conn='${JSON.stringify(c).replace(/'/g, "&#39;")}'>
          <td class="fw-medium">${escapeHtml(c.businessName)}</td>
          ${cfg.apiModule === "superAdminBookingApi"
            ? `<td>${c.propertyName ? `<div class="fw-medium">${escapeHtml(c.propertyName)}</div><div class="text-body-secondary" style="font-size:.7rem">${escapeHtml(connId(c))}</div>` : escapeHtml(connId(c))}</td><td class="text-capitalize">${escapeHtml(c.environment || "")}</td>`
            : `<td class="font-monospace">${escapeHtml(connId(c))}</td>`}
          <td>${statusBadgeHtml(c)}</td>
          <td>${c.reviewCount}</td>
          <td>${c.failedSyncs}</td>
          <td class="text-body-secondary">${c.lastSyncAt ? new Date(c.lastSyncAt).toLocaleString() : "Never"}</td>
          <td>
            <button class="btn btn-sm btn-link rms-lc-test" title="Test connection"><i class="bi bi-plug"></i></button>
            <button class="btn btn-sm btn-link rms-lc-sync" title="Sync latest"><i class="bi bi-arrow-clockwise"></i></button>
            ${cfg.hasFullSync ? `<button class="btn btn-sm btn-link rms-lc-fullsync" title="Sync all reviews (full history)"><i class="bi bi-clock-history"></i></button>` : ""}
            <button class="btn btn-sm btn-link rms-lc-edit" title="Edit"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-sm btn-link rms-lc-toggle" title="Enable/Disable"><i class="bi bi-power"></i></button>
            ${cfg.hasResetCredentials ? `<button class="btn btn-sm btn-link rms-lc-reset" title="Reset credentials"><i class="bi bi-key"></i></button>` : ""}
            <button class="btn btn-sm btn-link rms-lc-logs" title="View logs"><i class="bi bi-file-text"></i></button>
            <button class="btn btn-sm btn-link text-danger rms-lc-delete" title="Delete"><i class="bi bi-trash"></i></button>
          </td>
        </tr>
        <tr class="d-none" id="lc-logs-row-${c.id}"><td colspan="${colspan}" class="bg-body-tertiary"><div id="lc-logs-body-${c.id}" class="small py-2"></div></td></tr>`).join("")
        : `<tr><td colspan="${colspan}" class="text-center text-body-secondary py-4">No ${cfg.label} connections configured yet</td></tr>`;
      wireConnRowEvents();
    } catch {
      tbody.innerHTML = `<tr><td colspan="${colspan}" class="text-center text-danger py-4">Failed to load connections</td></tr>`;
    }
  }

  function wireConnRowEvents() {
    document.querySelectorAll("tr[data-conn]").forEach(tr => {
      const c = JSON.parse(tr.getAttribute("data-conn"));
      const q = (sel) => tr.querySelector(sel);
      if (q(".rms-lc-test")) q(".rms-lc-test").addEventListener("click", async () => {
        try { const res = await adapter.testConnection(c.id); (res.data.success ? RMS.ui.toast.success : RMS.ui.toast.error)(res.data.message); }
        catch { RMS.ui.toast.error("Test connection failed"); }
      });
      if (q(".rms-lc-sync")) q(".rms-lc-sync").addEventListener("click", async () => {
        try { await adapter.forceSync(c.id); RMS.ui.toast.info("Sync queued — check logs for progress and results."); loadConnections(); }
        catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to queue sync"); }
      });
      if (q(".rms-lc-fullsync")) q(".rms-lc-fullsync").addEventListener("click", async () => {
        try { await adapter.forceSync(c.id, true); RMS.ui.toast.info("Full sync queued — check logs for progress and results."); loadConnections(); }
        catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to queue sync"); }
      });
      if (q(".rms-lc-toggle")) q(".rms-lc-toggle").addEventListener("click", async () => {
        try { if (c.apiEnabled) await adapter.disable(c.id); else await adapter.enable(c.id); RMS.ui.toast.success("Updated"); loadConnections(); }
        catch { RMS.ui.toast.error("Failed to update"); }
      });
      if (q(".rms-lc-reset")) q(".rms-lc-reset").addEventListener("click", async () => {
        const ok = await RMS.ui.confirm("Reset credentials for this property? The tenant will need to reconnect.", { title: "Reset Credentials", confirmLabel: "Reset", danger: true });
        if (!ok) return;
        try { await adapter.resetCredentials(c.id); RMS.ui.toast.success("Credentials reset — tenant must reconnect"); loadConnections(); }
        catch { RMS.ui.toast.error("Failed to reset credentials"); }
      });
      if (q(".rms-lc-edit")) q(".rms-lc-edit").addEventListener("click", () => openEditModal(c));
      if (q(".rms-lc-logs")) q(".rms-lc-logs").addEventListener("click", () => toggleLogs(c));
      if (q(".rms-lc-delete")) q(".rms-lc-delete").addEventListener("click", async () => {
        const ok = await RMS.ui.confirm(`Are you sure you want to remove ${c.propertyName || connId(c)}? This stops synchronization but preserves historical reviews.`, { title: "Remove Property", confirmLabel: "Delete", danger: true });
        if (!ok) return;
        try { await adapter.deleteProperty(c.id); RMS.ui.toast.success("Property removed"); loadConnections(); }
        catch { RMS.ui.toast.error("Failed to delete property"); }
      });
    });
  }

  async function toggleLogs(c) {
    const row = document.getElementById(`lc-logs-row-${c.id}`);
    const isHidden = row.classList.contains("d-none");
    document.querySelectorAll('[id^="lc-logs-row-"]').forEach(r => r.classList.add("d-none"));
    if (!isHidden) return;
    row.classList.remove("d-none");
    const body = document.getElementById(`lc-logs-body-${c.id}`);
    body.innerHTML = "Loading…";
    try {
      const logs = (await adapter.getLogs(c.id)).data.data || [];
      body.innerHTML = `<p class="fw-semibold small mb-2">Sync Logs</p>${c.lastError ? `<p class="text-danger small mb-2">Last error: ${escapeHtml(c.lastError)}</p>` : ""}
        ${logs.length ? logs.map(log => `<div class="d-flex justify-content-between small px-2 py-1 rounded bg-body mb-1">
          <span class="${log.status === "SUCCESS" ? "text-success" : log.status === "FAILED" ? "text-danger" : "text-warning"}">${escapeHtml(log.status)}</span>
          <span>${log.newReviews} new / ${log.reviewsFetched} fetched</span>
          <span class="text-body-secondary">${new Date(log.startedAt).toLocaleString()}</span>
        </div>`).join("") : `<p class="text-body-secondary small">No sync logs yet.</p>`}`;
    } catch { body.innerHTML = `<p class="text-danger small">Failed to load logs</p>`; }
  }

  // ── Add/Edit modal ───────────────────────────────────────────────────────
  let tenants = [];
  async function ensureTenants() {
    if (tenants.length) return;
    try { tenants = (await superAdminApi.getTenants({ limit: 500 })).data.data.tenants || []; } catch { tenants = []; }
  }

  function openPropertyForm(title, opts) {
    return new Promise(async (resolve) => {
      await ensureTenants();
      const idLabel = cfg.apiModule === "superAdminBookingApi" ? "Hotel ID" : "Property ID";
      let modalEl = document.getElementById("lc-property-modal");
      if (modalEl) modalEl.remove();
      modalEl = document.createElement("div");
      modalEl.className = "modal fade";
      modalEl.id = "lc-property-modal";
      modalEl.innerHTML = `<div class="modal-dialog modal-dialog-centered"><div class="modal-content">
        <div class="modal-header"><h5 class="modal-title">${escapeHtml(title)}</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body">
          <div class="mb-2"><label class="form-label small">Tenant</label>
            <select class="form-select" id="lc-form-tenant" ${opts.tenantLocked ? "disabled" : ""}>
              <option value="">Select tenant…</option>
              ${tenants.map(t => `<option value="${t.id}" ${t.id === opts.tenantId ? "selected" : ""}>${escapeHtml(t.name)}</option>`).join("")}
            </select>
          </div>
          <div class="mb-2"><label class="form-label small">${idLabel}</label><input type="text" class="form-control" id="lc-form-idfield" value="${escapeHtml(opts.idValue || "")}"></div>
          ${cfg.hasCredentials ? `
          <p class="small text-body-secondary mt-3 mb-2">Optional: only set if this property has its own dedicated machine account.${opts.currentUsernameMasked ? ` Currently using: <span class="font-monospace">${escapeHtml(opts.currentUsernameMasked)}</span>.` : ""}</p>
          <div class="row g-2">
            <div class="col-6"><label class="form-label small">Machine account username</label><input type="text" class="form-control" id="lc-form-username" placeholder="Leave blank to use platform default"></div>
            <div class="col-6"><label class="form-label small">Machine account password</label><input type="password" class="form-control" id="lc-form-password" placeholder="Leave blank to use platform default"></div>
          </div>` : ""}
        </div>
        <div class="modal-footer"><button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button class="btn btn-primary" id="lc-form-save">Save Property</button></div>
      </div></div>`;
      document.body.appendChild(modalEl);
      const bsModal = new bootstrap.Modal(modalEl);
      let resolved = false;
      document.getElementById("lc-form-save").addEventListener("click", () => {
        const tenantId = document.getElementById("lc-form-tenant").value;
        const idValue = document.getElementById("lc-form-idfield").value.trim();
        if (!tenantId) { RMS.ui.toast.error("Tenant is required"); return; }
        if (!idValue) { RMS.ui.toast.error(`${idLabel} is required`); return; }
        const form = { tenantId, idValue };
        if (cfg.hasCredentials) {
          form.username = document.getElementById("lc-form-username").value.trim();
          form.password = document.getElementById("lc-form-password").value.trim();
          if (form.username && !form.password) { RMS.ui.toast.error("Password is required when setting a username"); return; }
          if (form.password && !form.username) { RMS.ui.toast.error("Username is required when setting a password"); return; }
        }
        resolved = true;
        bsModal.hide();
        resolve(form);
      });
      modalEl.addEventListener("hidden.bs.modal", () => { modalEl.remove(); if (!resolved) resolve(null); });
      bsModal.show();
    });
  }

  document.getElementById("lc-add-property").addEventListener("click", async () => {
    const idField = cfg.apiModule === "superAdminBookingApi" ? "hotelId" : "propertyId";
    const form = await openPropertyForm(`Add ${cfg.label} Property`, {});
    if (!form) return;
    try {
      const payload = { tenantId: form.tenantId, [idField]: form.idValue };
      if (form.username) payload.username = form.username;
      if (form.password) payload.password = form.password;
      const res = await adapter.createProperty(payload);
      RMS.ui.toast.success((res.data && res.data.message) || "Property added successfully.");
      loadConnections();
    } catch (err) { RMS.ui.toast.error((err.response && err.response.data && (err.response.data.error || err.response.data.message)) || "Failed to create property"); }
  });

  async function openEditModal(c) {
    const idField = cfg.apiModule === "superAdminBookingApi" ? "hotelId" : "propertyId";
    const form = await openPropertyForm(`Edit ${cfg.label} Property`, { tenantId: c.businessId, tenantLocked: true, idValue: connId(c), currentUsernameMasked: c.usernameMasked });
    if (!form) return;
    try {
      const payload = { [idField]: form.idValue };
      if (form.username) payload.username = form.username;
      if (form.password) payload.password = form.password;
      await adapter.updateProperty(c.id, payload);
      RMS.ui.toast.success("Property updated");
      loadConnections();
    } catch (err) { RMS.ui.toast.error((err.response && err.response.data && (err.response.data.error || err.response.data.message)) || "Failed to update property"); }
  }

  // ── Properties tab ───────────────────────────────────────────────────────
  let allProperties = [];
  async function loadProperties() {
    const tbody = document.getElementById("lc-properties-tbody");
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-body-secondary py-4">Loading…</td></tr>`;
    try {
      allProperties = (await adapter.getAllProperties()).data.data || [];
      renderProperties("");
    } catch {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center text-danger py-4">Failed to load properties</td></tr>`;
    }
  }
  function renderProperties(search) {
    search = (search || "").toLowerCase();
    const filtered = allProperties.filter(p => !search || p.name.toLowerCase().includes(search) || p.businessName.toLowerCase().includes(search));
    document.getElementById("lc-properties-tbody").innerHTML = filtered.length ? filtered.map(p => `
      <tr>
        <td class="fw-medium">${escapeHtml(p.name)}</td>
        <td>${escapeHtml(p.businessName)}</td>
        <td class="text-body-secondary">${escapeHtml([p.city, p.country].filter(Boolean).join(", ") || "-")}</td>
        <td>${p.bookingConfigured ? `<span class="badge ${p.apiEnabled ? "text-bg-success-subtle text-success-emphasis" : "text-bg-secondary-subtle text-secondary-emphasis"}"><i class="bi ${p.apiEnabled ? "bi-check-circle" : "bi-x-circle"} me-1"></i>${p.apiEnabled ? "Connected" : "Configured (disabled)"}</span>` : `<span class="text-body-secondary small">Not configured</span>`}</td>
        <td>${p.reviewCount}</td>
      </tr>`).join("") : `<tr><td colspan="5" class="text-center text-body-secondary py-4">No properties found across any tenant</td></tr>`;
  }
  document.getElementById("lc-properties-search").addEventListener("input", debounce((e) => renderProperties(e.target.value), 250));

  // ── Reviews tab ──────────────────────────────────────────────────────────
  const reviewsState = { page: 1, search: "" };
  async function loadReviews() {
    const tbody = document.getElementById("lc-reviews-tbody");
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-body-secondary py-4">Loading…</td></tr>`;
    try {
      const res = await adapter.getAllReviews({ search: reviewsState.search || undefined, page: reviewsState.page, limit: 20 });
      const { reviews = [], total = 0, totalPages = 1 } = res.data.data;
      tbody.innerHTML = reviews.length ? reviews.map(r => `
        <tr>
          <td class="text-nowrap">${new Date(r.createdTimestamp).toLocaleDateString()}</td>
          <td>${escapeHtml(r.business.name)}</td>
          <td class="fw-medium">${escapeHtml(r.guestName)}</td>
          <td class="text-truncate" style="max-width:220px">${escapeHtml(r.headline || "-")}</td>
          <td class="fw-semibold text-warning">${r.overallScore}/10</td>
          <td><span class="badge ${r.isReplied ? "text-bg-success-subtle text-success-emphasis" : "text-bg-warning-subtle text-warning-emphasis"}">${r.isReplied ? "Replied" : "Not replied"}</span></td>
        </tr>`).join("") : `<tr><td colspan="6" class="text-center text-body-secondary py-4">No reviews found across any tenant</td></tr>`;
      const wrap = document.getElementById("lc-reviews-pagination-wrap");
      if (totalPages > 1) {
        wrap.classList.remove("d-none");
        document.getElementById("lc-reviews-page-info").textContent = `Page ${reviewsState.page} of ${totalPages} · ${total} reviews`;
        document.getElementById("lc-reviews-page-prev").disabled = reviewsState.page === 1;
        document.getElementById("lc-reviews-page-next").disabled = reviewsState.page === totalPages;
        document.getElementById("lc-reviews-page-prev").onclick = () => { reviewsState.page--; loadReviews(); };
        document.getElementById("lc-reviews-page-next").onclick = () => { reviewsState.page++; loadReviews(); };
      } else wrap.classList.add("d-none");
    } catch {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center text-danger py-4">Failed to load reviews</td></tr>`;
    }
  }
  document.getElementById("lc-reviews-search").addEventListener("input", debounce((e) => { reviewsState.search = e.target.value; reviewsState.page = 1; loadReviews(); }, 350));

  loadConnections();
})();
