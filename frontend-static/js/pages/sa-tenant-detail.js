(function () {
  const { escapeHtml, debounce } = RMS.format;
  const { superAdminApi } = RMS.api;
  const id = new URLSearchParams(location.search).get("id");

  const EMPTY_PROPERTY = { name: "", propertyType: "hotel", starRating: "", address: "", city: "", state: "", country: "", phone: "", email: "", website: "", description: "", managerName: "", managerTitle: "", aiInstructions: "" };
  const STATUS_CLS = { active: "text-bg-success-subtle text-success-emphasis", trial: "text-bg-warning-subtle text-warning-emphasis", suspended: "text-bg-danger-subtle text-danger-emphasis", expired: "text-bg-warning-subtle text-warning-emphasis" };

  let tenant = null;
  let modules = [];
  let limitsEdit = {};
  const loadedTabs = new Set();

  const userModal = new bootstrap.Modal(document.getElementById("std-user-modal"));
  const propertyModal = new bootstrap.Modal(document.getElementById("std-property-modal"));
  const pwRevealModal = new bootstrap.Modal(document.getElementById("std-pwreveal-modal"));
  const placeIdModal = new bootstrap.Modal(document.getElementById("std-placeid-modal"));

  function fieldRow(label, val) {
    return `<div class="d-flex justify-content-between small mb-1"><span class="text-body-secondary">${label}</span><span>${val}</span></div>`;
  }

  async function load() {
    try {
      const res = await superAdminApi.getTenant(id);
      const data = res.data.data;
      tenant = data.business;
      modules = data.modules || [];
      if (!tenant) { document.getElementById("std-notfound").classList.remove("d-none"); document.getElementById("std-loading").classList.add("d-none"); return; }
      render();
    } catch {
      document.getElementById("std-notfound").classList.remove("d-none");
    } finally {
      document.getElementById("std-loading").classList.add("d-none");
    }
  }

  function render() {
    document.getElementById("std-content").classList.remove("d-none");
    document.getElementById("std-name").textContent = tenant.name;
    document.getElementById("std-email").textContent = tenant.email;
    const badge = document.getElementById("std-status-badge");
    badge.className = "badge rounded-pill " + (STATUS_CLS[tenant.status] || "text-bg-secondary-subtle text-secondary-emphasis");
    badge.textContent = tenant.status;
    document.getElementById("std-suspend").classList.toggle("d-none", tenant.status === "suspended");
    document.getElementById("std-activate").classList.toggle("d-none", tenant.status !== "suspended");

    document.getElementById("std-business-details").innerHTML = [
      ["Phone", tenant.phone], ["Website", tenant.website], ["Address", tenant.address],
      ["City", tenant.city], ["State", tenant.state], ["Country", tenant.country],
      ["GST Number", tenant.gstNumber], ["Timezone", tenant.timezone], ["Currency", tenant.currency], ["Language", tenant.language],
    ].filter(([, v]) => v).map(([l, v]) => fieldRow(l, escapeHtml(String(v)))).join("");

    document.getElementById("std-placeid").textContent = tenant.placeId || "Not set";
    document.getElementById("std-placeid-edit-label").textContent = tenant.placeId ? "Change" : "Set";

    document.getElementById("std-subscription").innerHTML = [
      ["Plan", tenant.plan || "—"],
      ["Trial Ends", tenant.trialEndsAt ? new Date(tenant.trialEndsAt).toLocaleDateString() : "—"],
      ["Expires", tenant.expiresAt ? new Date(tenant.expiresAt).toLocaleDateString() : "—"],
      ["Suspended At", tenant.suspendedAt ? new Date(tenant.suspendedAt).toLocaleDateString() : "—"],
      ["Suspend Reason", tenant.suspendReason || "—"],
    ].map(([l, v]) => fieldRow(l, escapeHtml(String(v)))).join("");

    document.getElementById("std-timestamps").innerHTML = [
      ["Created", new Date(tenant.createdAt).toLocaleString()], ["Updated", new Date(tenant.updatedAt).toLocaleString()],
    ].map(([l, v]) => fieldRow(l, escapeHtml(v))).join("");

    renderModules();

    const limits = {
      maxHotels: tenant.maxHotels, maxUsers: tenant.maxUsers, maxRooms: tenant.maxRooms, maxBookings: tenant.maxBookings,
      storageLimit: tenant.storageLimit, apiCallsLimit: tenant.apiCallsLimit, smsCredits: tenant.smsCredits,
      emailLimit: tenant.emailLimit, whatsappCredits: tenant.whatsappCredits, maxAiTokens: tenant.maxAiTokens,
    };
    document.getElementById("std-limits-grid").innerHTML = Object.entries(limits).map(([key, val]) => `
      <div class="col-md-6"><label class="form-label small text-body-secondary text-capitalize">${key.replace(/([A-Z])/g, " $1")}</label>
        <input type="number" min="0" class="form-control rms-limit-input" data-key="${key}" value="${limitsEdit[key] !== undefined ? limitsEdit[key] : (val || 0)}"></div>`).join("");
    document.querySelectorAll(".rms-limit-input").forEach(el => el.addEventListener("input", () => {
      limitsEdit[el.getAttribute("data-key")] = Number(el.value);
      document.getElementById("std-save-limits").classList.remove("d-none");
    }));
  }

  function renderModules() {
    document.getElementById("std-modules-grid").innerHTML = modules.map(m => `
      <div class="col-6"><div class="d-flex align-items-center justify-content-between p-3 border rounded-3 ${m.isEnabled ? "border-primary bg-primary-subtle bg-opacity-10" : ""}">
        <span class="small fw-medium text-capitalize">${escapeHtml(m.module.replace(/_/g, " "))}</span>
        <input type="checkbox" class="form-check-input rms-module-toggle" data-module="${m.module}" ${m.isEnabled ? "checked" : ""}>
      </div></div>`).join("");
    document.querySelectorAll(".rms-module-toggle").forEach(cb => cb.addEventListener("change", async () => {
      const moduleKey = cb.getAttribute("data-module");
      const updated = modules.map(m => ({ module: m.module, isEnabled: m.module === moduleKey ? cb.checked : m.isEnabled }));
      try {
        await superAdminApi.updateModules(id, updated);
        modules = updated.map(u => ({ module: u.module, isEnabled: u.isEnabled }));
        RMS.ui.toast.success("Modules updated");
      } catch { RMS.ui.toast.error("Failed to update modules"); cb.checked = !cb.checked; }
    }));
  }

  document.getElementById("std-save-limits").addEventListener("click", async () => {
    try {
      await superAdminApi.updateLimits(id, limitsEdit);
      RMS.ui.toast.success("Limits saved");
      limitsEdit = {};
      document.getElementById("std-save-limits").classList.add("d-none");
      load();
    } catch { RMS.ui.toast.error("Failed to save limits"); }
  });

  // Tabs
  document.querySelectorAll("#std-tabs button").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll("#std-tabs button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const tab = btn.getAttribute("data-tab");
    ["overview", "modules", "limits", "users", "properties", "audit"].forEach(t => document.getElementById(`std-tab-${t}`).classList.toggle("d-none", t !== tab));
    if (tab === "users" && !loadedTabs.has("users")) { loadedTabs.add("users"); loadUsers(); }
    if (tab === "properties" && !loadedTabs.has("properties")) { loadedTabs.add("properties"); loadProperties(); }
    if (tab === "audit" && !loadedTabs.has("audit")) { loadedTabs.add("audit"); loadAudit(); }
  }));

  // Overview actions
  document.getElementById("std-impersonate").addEventListener("click", async () => {
    try {
      const res = await superAdminApi.impersonate(id);
      const { token, user } = res.data.data;
      RMS.ui.toast.success(`Impersonating ${user.name}`);
      window.open(`/dashboard.html?impersonate_token=${encodeURIComponent(token)}`, "_blank");
    } catch { RMS.ui.toast.error("Failed to impersonate"); }
  });
  document.getElementById("std-reset-pw").addEventListener("click", async () => {
    try {
      const res = await superAdminApi.resetPassword(id);
      const newPass = res.data.data && res.data.data.newPassword;
      if (newPass) showPwReveal("Password Reset", newPass);
    } catch { RMS.ui.toast.error("Failed to reset password"); }
  });
  document.getElementById("std-suspend").addEventListener("click", async () => {
    try { await superAdminApi.suspendTenant(id, "Suspended by admin"); RMS.ui.toast.success("Tenant suspended"); load(); }
    catch { RMS.ui.toast.error("Failed to suspend"); }
  });
  document.getElementById("std-activate").addEventListener("click", async () => {
    try { await superAdminApi.activateTenant(id); RMS.ui.toast.success("Tenant activated"); load(); }
    catch { RMS.ui.toast.error("Failed to activate"); }
  });

  function showPwReveal(title, password) {
    document.getElementById("std-pwreveal-title").textContent = title;
    document.getElementById("std-pwreveal-value").value = password;
    pwRevealModal.show();
  }
  document.getElementById("std-pwreveal-copy").addEventListener("click", () => {
    navigator.clipboard.writeText(document.getElementById("std-pwreveal-value").value);
    RMS.ui.toast.success("Copied to clipboard");
  });

  // Place ID modal
  document.getElementById("std-placeid-edit").addEventListener("click", () => {
    document.getElementById("std-placeid-search").value = "";
    document.getElementById("std-placeid-results").classList.add("d-none");
    document.getElementById("std-placeid-manual").value = tenant.placeId || "";
    placeIdModal.show();
  });
  document.getElementById("std-placeid-search").addEventListener("input", debounce(async (e) => {
    const q = e.target.value.trim();
    const resultsEl = document.getElementById("std-placeid-results");
    if (!q) { resultsEl.classList.add("d-none"); return; }
    try {
      const results = (await superAdminApi.searchPlace(q)).data.data || [];
      resultsEl.innerHTML = results.map((p, i) => `<button type="button" class="list-group-item list-group-item-action rms-placeid-pick" data-idx="${i}"><div class="small fw-medium">${escapeHtml(p.mainText)}</div><div class="small text-body-secondary">${escapeHtml(p.secondaryText)}</div></button>`).join("");
      resultsEl.classList.toggle("d-none", results.length === 0);
      resultsEl.querySelectorAll(".rms-placeid-pick").forEach(btn => btn.addEventListener("click", async () => {
        const p = results[+btn.getAttribute("data-idx")];
        try {
          const details = (await superAdminApi.getPlaceDetails(p.placeId)).data.data;
          savePlaceId(details.placeId || p.placeId);
        } catch { RMS.ui.toast.error("Could not fetch place details"); }
      }));
    } catch { RMS.ui.toast.error("Place search failed"); }
  }, 400));
  document.getElementById("std-placeid-save").addEventListener("click", () => {
    const val = document.getElementById("std-placeid-manual").value.trim();
    if (val) savePlaceId(val);
  });
  async function savePlaceId(placeId) {
    try {
      await superAdminApi.updateTenant(id, { placeId });
      RMS.ui.toast.success("Google Place ID updated");
      placeIdModal.hide();
      load();
    } catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to update Place ID"); }
  }

  // Users
  async function loadUsers() {
    const tbody = document.getElementById("std-users-tbody");
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-body-secondary py-4">Loading…</td></tr>`;
    try {
      const res = await superAdminApi.getTenantUsers(id);
      const users = (res.data.data && res.data.data.users) || [];
      tbody.innerHTML = users.length ? users.map(u => `
        <tr data-user='${JSON.stringify(u).replace(/'/g, "&#39;")}'>
          <td><div class="small fw-medium">${escapeHtml(u.name)}</div><div class="text-body-secondary" style="font-size:.7rem">${escapeHtml(u.email)}</div></td>
          <td class="small text-capitalize">${escapeHtml(u.role)}</td>
          <td><span class="badge rounded-pill ${u.isActive ? "text-bg-success-subtle text-success-emphasis" : "text-bg-secondary-subtle text-secondary-emphasis"}">${u.isActive ? "Active" : "Inactive"}</span></td>
          <td class="small text-body-secondary">${u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "Never"}</td>
          <td class="text-end">
            <button class="btn btn-sm btn-link rms-user-edit" data-id="${u.id}" title="Edit"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-sm btn-link rms-user-resetpw" data-id="${u.id}" title="Reset Password"><i class="bi bi-key"></i></button>
            ${u.isActive && u.id !== tenant.ownerId ? `<button class="btn btn-sm btn-link text-danger rms-user-remove" data-id="${u.id}" data-name="${escapeHtml(u.name)}" data-email="${escapeHtml(u.email)}" title="Deactivate"><i class="bi bi-person-dash"></i></button>` : ""}
          </td>
        </tr>`).join("") : `<tr><td colspan="5" class="text-center text-body-secondary py-4">No users yet</td></tr>`;

      tbody.querySelectorAll("tr[data-user]").forEach(tr => {
        const u = JSON.parse(tr.getAttribute("data-user"));
        const editBtn = tr.querySelector(".rms-user-edit");
        if (editBtn) editBtn.addEventListener("click", () => openEditUser(u));
      });
      tbody.querySelectorAll(".rms-user-resetpw").forEach(btn => btn.addEventListener("click", async () => {
        try {
          const res = await superAdminApi.resetTenantUserPassword(id, btn.getAttribute("data-id"));
          const newPass = res.data.data && res.data.data.newPassword;
          if (newPass) showPwReveal("Password Reset", newPass);
        } catch { RMS.ui.toast.error("Failed to reset password"); }
      }));
      tbody.querySelectorAll(".rms-user-remove").forEach(btn => btn.addEventListener("click", async () => {
        const ok = await RMS.ui.confirm(`Deactivate ${btn.getAttribute("data-name")} (${btn.getAttribute("data-email")})? They will lose access immediately but can be reactivated later.`, { title: "Deactivate User", confirmLabel: "Deactivate", danger: true });
        if (!ok) return;
        try { await superAdminApi.deleteTenantUser(id, btn.getAttribute("data-id")); RMS.ui.toast.success("User deactivated"); loadUsers(); }
        catch { RMS.ui.toast.error("Failed to deactivate user"); }
      }));
    } catch {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center text-danger py-4">Failed to load users</td></tr>`;
    }
  }

  let editingUserId = null;
  document.getElementById("std-add-user").addEventListener("click", () => {
    editingUserId = null;
    document.getElementById("std-user-modal-title").textContent = "Add User";
    document.getElementById("std-user-save-label").textContent = "Create User";
    document.getElementById("std-user-password-wrap").classList.remove("d-none");
    document.getElementById("std-user-name").value = "";
    document.getElementById("std-user-email").value = "";
    document.getElementById("std-user-role").value = "STAFF";
    document.getElementById("std-user-password").value = "";
    userModal.show();
  });
  function openEditUser(u) {
    editingUserId = u.id;
    document.getElementById("std-user-modal-title").textContent = "Edit User";
    document.getElementById("std-user-save-label").textContent = "Save Changes";
    document.getElementById("std-user-password-wrap").classList.add("d-none");
    document.getElementById("std-user-name").value = u.name;
    document.getElementById("std-user-email").value = u.email;
    document.getElementById("std-user-role").value = u.role;
    userModal.show();
  }
  document.getElementById("std-user-save").addEventListener("click", async () => {
    const name = document.getElementById("std-user-name").value.trim();
    const email = document.getElementById("std-user-email").value.trim();
    const role = document.getElementById("std-user-role").value;
    if (!name || !email) return;
    try {
      if (editingUserId) {
        await superAdminApi.updateTenantUser(id, editingUserId, { name, email, role });
        RMS.ui.toast.success("User updated");
      } else {
        const res = await superAdminApi.createTenantUser(id, { name, email, role, password: document.getElementById("std-user-password").value });
        const gen = res.data.data && res.data.data.generatedPassword;
        if (gen) showPwReveal("User Created", gen); else RMS.ui.toast.success("User created");
      }
      userModal.hide();
      loadUsers();
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to save user");
    }
  });

  // Properties
  async function loadProperties() {
    const tbody = document.getElementById("std-properties-tbody");
    tbody.innerHTML = `<tr><td colspan="4" class="text-center text-body-secondary py-4">Loading…</td></tr>`;
    try {
      const res = await superAdminApi.getTenantProperties(id);
      const { properties = [], activeId } = res.data.data || {};
      tbody.innerHTML = properties.length ? properties.map(p => `
        <tr data-property='${JSON.stringify(p).replace(/'/g, "&#39;")}'>
          <td><div class="small fw-medium">${escapeHtml(p.name)}</div>${p.id === activeId ? '<span class="badge text-bg-primary-subtle text-primary-emphasis" style="font-size:.6rem">ACTIVE</span>' : ""}</td>
          <td class="small text-capitalize">${escapeHtml((p.propertyType || "").replace(/_/g, " "))}</td>
          <td class="small text-body-secondary">${escapeHtml([p.city, p.country].filter(Boolean).join(", ") || "—")}</td>
          <td class="text-end">
            <button class="btn btn-sm btn-link rms-property-edit"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-sm btn-link text-danger rms-property-delete" data-id="${p.id}" data-name="${escapeHtml(p.name)}"><i class="bi bi-trash"></i></button>
          </td>
        </tr>`).join("") : `<tr><td colspan="4" class="text-center text-body-secondary py-4">No properties yet</td></tr>`;

      tbody.querySelectorAll("tr[data-property]").forEach(tr => {
        const p = JSON.parse(tr.getAttribute("data-property"));
        tr.querySelector(".rms-property-edit").addEventListener("click", () => openEditProperty(p));
      });
      tbody.querySelectorAll(".rms-property-delete").forEach(btn => btn.addEventListener("click", async () => {
        const ok = await RMS.ui.confirm(`Delete ${btn.getAttribute("data-name")}? This cannot be undone.`, { title: "Delete Property", confirmLabel: "Delete", danger: true });
        if (!ok) return;
        try { await superAdminApi.deleteTenantProperty(id, btn.getAttribute("data-id")); RMS.ui.toast.success("Property deleted"); loadProperties(); }
        catch { RMS.ui.toast.error("Failed to delete property"); }
      }));
    } catch {
      tbody.innerHTML = `<tr><td colspan="4" class="text-center text-danger py-4">Failed to load properties</td></tr>`;
    }
  }

  let editingPropertyId = null;
  function fillPropertyForm(p) {
    document.getElementById("std-prop-name").value = p.name || "";
    document.getElementById("std-prop-type").value = p.propertyType || "hotel";
    document.getElementById("std-prop-star").value = p.starRating || "";
    document.getElementById("std-prop-address").value = p.address || "";
    document.getElementById("std-prop-city").value = p.city || "";
    document.getElementById("std-prop-state").value = p.state || "";
    document.getElementById("std-prop-country").value = p.country || "";
    document.getElementById("std-prop-phone").value = p.phone || "";
    document.getElementById("std-prop-email").value = p.email || "";
    document.getElementById("std-prop-website").value = p.website || "";
    document.getElementById("std-prop-managername").value = p.managerName || "";
    document.getElementById("std-prop-managertitle").value = p.managerTitle || "";
    document.getElementById("std-prop-description").value = p.description || "";
    document.getElementById("std-prop-aiinstructions").value = p.aiInstructions || "";
  }
  document.getElementById("std-add-property").addEventListener("click", () => {
    editingPropertyId = null;
    document.getElementById("std-property-modal-title").textContent = "Add Property";
    document.getElementById("std-property-save-label").textContent = "Create Property";
    fillPropertyForm(EMPTY_PROPERTY);
    propertyModal.show();
  });
  function openEditProperty(p) {
    editingPropertyId = p.id;
    document.getElementById("std-property-modal-title").textContent = "Edit Property";
    document.getElementById("std-property-save-label").textContent = "Save Changes";
    fillPropertyForm(p);
    propertyModal.show();
  }
  document.getElementById("std-property-save").addEventListener("click", async () => {
    const form = {
      name: document.getElementById("std-prop-name").value.trim(),
      propertyType: document.getElementById("std-prop-type").value,
      starRating: document.getElementById("std-prop-star").value,
      address: document.getElementById("std-prop-address").value,
      city: document.getElementById("std-prop-city").value,
      state: document.getElementById("std-prop-state").value,
      country: document.getElementById("std-prop-country").value,
      phone: document.getElementById("std-prop-phone").value,
      email: document.getElementById("std-prop-email").value,
      website: document.getElementById("std-prop-website").value,
      managerName: document.getElementById("std-prop-managername").value,
      managerTitle: document.getElementById("std-prop-managertitle").value,
      description: document.getElementById("std-prop-description").value,
      aiInstructions: document.getElementById("std-prop-aiinstructions").value,
    };
    if (!form.name) return;
    try {
      if (editingPropertyId) { await superAdminApi.updateTenantProperty(id, editingPropertyId, form); RMS.ui.toast.success("Property updated"); }
      else { await superAdminApi.createTenantProperty(id, form); RMS.ui.toast.success("Property created"); }
      propertyModal.hide();
      loadProperties();
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to save property");
    }
  });

  // Audit
  async function loadAudit() {
    const tbody = document.getElementById("std-audit-tbody");
    tbody.innerHTML = `<tr><td colspan="4" class="text-center text-body-secondary py-4">Loading…</td></tr>`;
    try {
      const res = await superAdminApi.getTenantAudit(id);
      const logs = (res.data.data && res.data.data.logs) || [];
      tbody.innerHTML = logs.length ? logs.map(log => `
        <tr>
          <td class="font-monospace text-primary">${escapeHtml(log.action)}</td>
          <td class="text-capitalize">${escapeHtml(log.entityType)}</td>
          <td class="text-body-secondary">${escapeHtml((log.user && log.user.name) || (log.superAdmin && log.superAdmin.name) || "System")}</td>
          <td class="text-body-secondary">${new Date(log.createdAt).toLocaleString()}</td>
        </tr>`).join("") : `<tr><td colspan="4" class="text-center text-body-secondary py-4">No audit logs</td></tr>`;
    } catch {
      tbody.innerHTML = `<tr><td colspan="4" class="text-center text-danger py-4">Failed to load audit logs</td></tr>`;
    }
  }

  load();
})();
