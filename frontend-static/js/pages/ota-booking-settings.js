(function () {
  const { escapeHtml } = RMS.format;
  const { bookingComApi, propertiesApi } = RMS.api;
  const user = RMS.auth.tenant.getUser();
  const isOwner = String((user && user.role) || "").toUpperCase() === "OWNER";

  let hotelId = "";
  let properties = [];
  let config = null;

  async function init() {
    try {
      const r = await propertiesApi.getAll();
      const data = r.data.data || {};
      properties = data.properties || [];
      const sel = document.getElementById("bks-hotel-select");
      if (properties.length === 0) sel.innerHTML = `<option value="">No properties yet — add one under Properties</option>`;
      else sel.innerHTML = properties.map(p => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join("");
      hotelId = data.activeId || (properties[0] && properties[0].id) || "";
      sel.value = hotelId;
      if (hotelId) await loadConfig();
    } catch {}

    if (isOwner) {
      document.getElementById("bks-access-card").classList.remove("d-none");
      loadAccess();
    }
  }

  async function loadConfig() {
    document.getElementById("bks-form").classList.add("d-none");
    document.getElementById("bks-health").classList.add("d-none");
    try {
      const res = await bookingComApi.getConfig(hotelId);
      config = res.data.data;
      document.getElementById("bks-hotel-id").value = config.bookingHotelId || "";
      document.getElementById("bks-environment").value = config.environment || "production";
      document.getElementById("bks-api-enabled").checked = !!config.apiEnabled;
      document.getElementById("bks-autosync-enabled").checked = !!config.autoSyncEnabled;
      document.getElementById("bks-reviewsync-enabled").checked = config.reviewSyncEnabled !== false;
      document.getElementById("bks-reply-enabled").checked = config.replyEnabled !== false;
      document.getElementById("bks-form").classList.remove("d-none");

      if (config.healthStatus) {
        const box = document.getElementById("bks-health");
        const tone = config.healthStatus === "healthy" ? "success" : config.healthStatus === "degraded" ? "warning" : "danger";
        box.className = `alert alert-${tone} py-2 small`;
        box.innerHTML = `Status: ${escapeHtml(config.healthStatus)}${config.lastSyncAt ? ` · Last sync ${new Date(config.lastSyncAt).toLocaleString()}` : ""}${config.lastError ? ` · ${escapeHtml(config.lastError)}` : ""}`;
      }
    } catch {
      config = null;
      document.getElementById("bks-hotel-id").value = "";
      document.getElementById("bks-environment").value = "production";
      document.getElementById("bks-api-enabled").checked = false;
      document.getElementById("bks-autosync-enabled").checked = false;
      document.getElementById("bks-reviewsync-enabled").checked = true;
      document.getElementById("bks-reply-enabled").checked = true;
      document.getElementById("bks-form").classList.remove("d-none");
    }
  }

  document.getElementById("bks-hotel-select").addEventListener("change", (e) => { hotelId = e.target.value; if (hotelId) loadConfig(); });

  document.getElementById("bks-save").addEventListener("click", async () => {
    const btn = document.getElementById("bks-save");
    btn.disabled = true;
    document.getElementById("bks-save-label").textContent = "Saving…";
    try {
      await bookingComApi.saveConfig(hotelId, {
        bookingHotelId: document.getElementById("bks-hotel-id").value,
        environment: document.getElementById("bks-environment").value,
        apiEnabled: document.getElementById("bks-api-enabled").checked,
        autoSyncEnabled: document.getElementById("bks-autosync-enabled").checked,
        reviewSyncEnabled: document.getElementById("bks-reviewsync-enabled").checked,
        replyEnabled: document.getElementById("bks-reply-enabled").checked,
      });
      RMS.ui.toast.success("Configuration saved");
      loadConfig();
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to save configuration");
    } finally {
      btn.disabled = false;
      document.getElementById("bks-save-label").textContent = "Save Configuration";
    }
  });

  document.getElementById("bks-test").addEventListener("click", async () => {
    const btn = document.getElementById("bks-test");
    btn.disabled = true;
    try {
      const res = await bookingComApi.testConnection(hotelId);
      (res.data.success ? RMS.ui.toast.success : RMS.ui.toast.error)(res.data.message);
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Test connection failed");
    } finally {
      btn.disabled = false;
    }
  });

  let selections = {};

  async function loadAccess() {
    const body = document.getElementById("bks-access-body");
    body.innerHTML = `<div class="rms-skeleton" style="height:80px"></div>`;
    try {
      const res = await bookingComApi.getPropertyAccess();
      const { users = [], properties: accessProps = [] } = res.data.data || {};
      selections = Object.fromEntries(users.map(u => [u.id, u.assignedHotelIds || []]));
      if (users.length === 0) { body.innerHTML = `<p class="text-body-secondary small">No other team members yet.</p>`; return; }
      if (accessProps.length === 0) { body.innerHTML = `<p class="text-body-secondary small">Add a property first under Properties.</p>`; return; }

      body.innerHTML = users.map(u => `
        <div class="border rounded-3 p-3 mb-2" data-user-id="${u.id}">
          <div class="d-flex align-items-center justify-content-between mb-2">
            <div><span class="small fw-medium">${escapeHtml(u.name)} <span class="text-body-secondary">(${escapeHtml(u.role)})</span></span><div class="text-body-secondary small">${escapeHtml(u.email)}</div></div>
            <button class="btn btn-primary btn-sm rms-access-save" data-user-id="${u.id}"><i class="bi bi-save me-1"></i>Save</button>
          </div>
          <div class="d-flex flex-wrap gap-2">
            ${accessProps.map(p => `
              <label class="d-flex align-items-center gap-1 px-2 py-1 rounded-pill border small rms-access-checkbox-label" style="cursor:pointer">
                <input type="checkbox" class="form-check-input rms-access-checkbox" data-user-id="${u.id}" data-hotel-id="${p.id}" ${(selections[u.id] || []).includes(p.id) ? "checked" : ""}>
                ${escapeHtml(p.name)}
              </label>`).join("")}
          </div>
        </div>`).join("");

      body.querySelectorAll(".rms-access-checkbox").forEach(cb => cb.addEventListener("change", () => {
        const uid = cb.getAttribute("data-user-id"), hid = cb.getAttribute("data-hotel-id");
        const current = selections[uid] || [];
        selections[uid] = cb.checked ? [...current, hid] : current.filter(h => h !== hid);
      }));
      body.querySelectorAll(".rms-access-save").forEach(btn => btn.addEventListener("click", async () => {
        const uid = btn.getAttribute("data-user-id");
        btn.disabled = true;
        try {
          await bookingComApi.setPropertyAccess(uid, selections[uid] || []);
          RMS.ui.toast.success("Property access updated");
        } catch (err) {
          RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to update property access");
        } finally {
          btn.disabled = false;
        }
      }));
    } catch {
      body.innerHTML = `<p class="text-danger small">Failed to load property access</p>`;
    }
  }

  init();
})();
