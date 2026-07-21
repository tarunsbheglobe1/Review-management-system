(function () {
  const { escapeHtml } = RMS.format;
  const { superAdminApi } = RMS.api;
  const currentAdmin = RMS.auth.superadmin.getUser();

  const createModal = new bootstrap.Modal(document.getElementById("saa-create-modal"));
  const editModal = new bootstrap.Modal(document.getElementById("saa-edit-modal"));
  const resetModal = new bootstrap.Modal(document.getElementById("saa-reset-modal"));
  const mypwModal = new bootstrap.Modal(document.getElementById("saa-mypw-modal"));

  let editingId = null;
  let resetTargetId = null;

  function rowHtml(a) {
    const isSelf = currentAdmin && a.id === currentAdmin.id;
    return `<tr>
      <td><div class="d-flex align-items-center gap-2"><div class="avatar-circle" style="background:linear-gradient(135deg,#ef4444,#ea580c)">${a.name.charAt(0).toUpperCase()}</div><div><div class="small fw-medium">${escapeHtml(a.name)}</div>${isSelf ? '<span class="badge text-bg-danger-subtle text-danger-emphasis" style="font-size:.6rem">You</span>' : ""}</div></div></td>
      <td class="small font-monospace">${escapeHtml(a.email)}</td>
      <td><span class="badge rounded-pill ${a.isActive ? "text-bg-success-subtle text-success-emphasis" : "text-bg-secondary-subtle text-secondary-emphasis"}">${a.isActive ? "Active" : "Inactive"}</span></td>
      <td class="small text-body-secondary">${a.lastLogin ? new Date(a.lastLogin).toLocaleString() : "Never"}</td>
      <td class="text-end">
        <button class="btn btn-sm btn-link rms-admin-edit" data-id="${a.id}" data-name="${escapeHtml(a.name)}" data-email="${escapeHtml(a.email)}" title="Edit"><i class="bi bi-pencil"></i></button>
        <button class="btn btn-sm btn-link rms-admin-reset" data-id="${a.id}" data-name="${escapeHtml(a.name)}" title="Reset Password"><i class="bi bi-key"></i></button>
        <button class="btn btn-sm btn-link rms-admin-toggle" data-id="${a.id}" data-active="${a.isActive}" ${isSelf ? "disabled" : ""} title="${a.isActive ? "Deactivate" : "Activate"}"><i class="bi ${a.isActive ? "bi-shield-slash" : "bi-shield-check"}"></i></button>
        <button class="btn btn-sm btn-link text-danger rms-admin-delete" data-id="${a.id}" data-name="${escapeHtml(a.name)}" data-email="${escapeHtml(a.email)}" ${isSelf ? "disabled" : ""} title="Delete"><i class="bi bi-trash"></i></button>
      </td>
    </tr>`;
  }

  async function load() {
    const tbody = document.getElementById("saa-tbody");
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-body-secondary py-4">Loading…</td></tr>`;
    try {
      const admins = (await superAdminApi.getAdmins()).data.data || [];
      tbody.innerHTML = admins.length ? admins.map(rowHtml).join("") : `<tr><td colspan="5" class="text-center text-body-secondary py-4">No admin accounts found</td></tr>`;
      wireRowEvents();
    } catch {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center text-danger py-4">Failed to load admins</td></tr>`;
    }
  }

  function wireRowEvents() {
    document.querySelectorAll(".rms-admin-edit").forEach(btn => btn.addEventListener("click", () => {
      editingId = btn.getAttribute("data-id");
      document.getElementById("saa-edit-name").value = btn.getAttribute("data-name");
      document.getElementById("saa-edit-email").value = btn.getAttribute("data-email");
      editModal.show();
    }));
    document.querySelectorAll(".rms-admin-reset").forEach(btn => btn.addEventListener("click", () => {
      resetTargetId = btn.getAttribute("data-id");
      document.getElementById("saa-reset-title").textContent = `Reset Password — ${btn.getAttribute("data-name")}`;
      document.getElementById("saa-reset-password").value = "";
      resetModal.show();
    }));
    document.querySelectorAll(".rms-admin-toggle").forEach(btn => btn.addEventListener("click", async () => {
      const isActive = btn.getAttribute("data-active") === "true";
      try { await superAdminApi.updateAdmin(btn.getAttribute("data-id"), { isActive: !isActive }); RMS.ui.toast.success("Status updated"); load(); }
      catch { RMS.ui.toast.error("Failed to update status"); }
    }));
    document.querySelectorAll(".rms-admin-delete").forEach(btn => btn.addEventListener("click", async () => {
      const ok = await RMS.ui.confirm(`Are you sure you want to delete ${btn.getAttribute("data-name")} (${btn.getAttribute("data-email")})? This action cannot be undone.`, { title: "Delete Admin Account", confirmLabel: "Delete Account", danger: true });
      if (!ok) return;
      try { await superAdminApi.deleteAdmin(btn.getAttribute("data-id")); RMS.ui.toast.success("Admin deleted"); load(); }
      catch { RMS.ui.toast.error("Failed to delete"); }
    }));
  }

  document.getElementById("saa-new").addEventListener("click", () => {
    document.getElementById("saa-create-name").value = "";
    document.getElementById("saa-create-email").value = "";
    document.getElementById("saa-create-password").value = "";
    createModal.show();
  });
  document.getElementById("saa-create-submit").addEventListener("click", async () => {
    const name = document.getElementById("saa-create-name").value.trim();
    const email = document.getElementById("saa-create-email").value.trim();
    const password = document.getElementById("saa-create-password").value;
    if (!name || !email || password.length < 8) { RMS.ui.toast.error("Fill all fields — password must be 8+ characters"); return; }
    try {
      await superAdminApi.createAdmin({ name, email, password });
      RMS.ui.toast.success("Admin account created");
      createModal.hide();
      load();
    } catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to create admin"); }
  });

  document.getElementById("saa-edit-submit").addEventListener("click", async () => {
    try {
      await superAdminApi.updateAdmin(editingId, { name: document.getElementById("saa-edit-name").value, email: document.getElementById("saa-edit-email").value });
      RMS.ui.toast.success("Admin updated");
      editModal.hide();
      load();
    } catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to update"); }
  });

  document.getElementById("saa-reset-submit").addEventListener("click", async () => {
    const pw = document.getElementById("saa-reset-password").value;
    if (pw.length < 8) { RMS.ui.toast.error("Password must be 8+ characters"); return; }
    try {
      await superAdminApi.resetAdminPassword(resetTargetId, pw);
      RMS.ui.toast.success("Password reset");
      resetModal.hide();
    } catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to reset password"); }
  });

  document.getElementById("saa-changemypw").addEventListener("click", () => {
    document.getElementById("saa-mypw-current").value = "";
    document.getElementById("saa-mypw-next").value = "";
    document.getElementById("saa-mypw-confirm").value = "";
    mypwModal.show();
  });
  document.getElementById("saa-mypw-submit").addEventListener("click", async () => {
    const current = document.getElementById("saa-mypw-current").value;
    const next = document.getElementById("saa-mypw-next").value;
    const confirm = document.getElementById("saa-mypw-confirm").value;
    if (!current || next.length < 8 || next !== confirm) { RMS.ui.toast.error("Check your inputs — new password must be 8+ characters and match"); return; }
    try {
      await superAdminApi.changeMyPassword(current, next);
      RMS.ui.toast.success("Password changed");
      mypwModal.hide();
    } catch (err) { RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to change password"); }
  });

  load();
})();
