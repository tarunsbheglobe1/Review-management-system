(function () {
  const { escapeHtml } = RMS.format;
  const { superAdminApi } = RMS.api;

  const STATUS_CLS = {
    active: "text-bg-success-subtle text-success-emphasis", trial: "text-bg-warning-subtle text-warning-emphasis",
    suspended: "text-bg-danger-subtle text-danger-emphasis", expired: "text-bg-warning-subtle text-warning-emphasis",
    inactive: "text-bg-secondary-subtle text-secondary-emphasis",
  };
  const STATUS_ICON = { active: "bi-check-circle", trial: "bi-clock", suspended: "bi-x-circle", expired: "bi-exclamation-triangle", inactive: "bi-exclamation-triangle" };

  const state = { page: 1, search: "", status: "" };
  let suspendId = null;
  const suspendModal = new bootstrap.Modal(document.getElementById("sat-suspend-modal"));

  function statusBadge(status) {
    status = status || "inactive";
    return `<span class="badge rounded-pill ${STATUS_CLS[status] || STATUS_CLS.inactive}"><i class="bi ${STATUS_ICON[status] || STATUS_ICON.inactive} me-1"></i>${escapeHtml(status)}</span>`;
  }

  function rowHtml(t) {
    return `<tr>
      <td><a href="/superadmin/tenant-detail.html?id=${t.id}" class="text-decoration-none"><div class="fw-medium small">${escapeHtml(t.name)}</div><div class="text-body-secondary" style="font-size:.7rem">${escapeHtml(t.email)}</div></a></td>
      <td>${statusBadge(t.status)}</td>
      <td class="small text-capitalize">${escapeHtml(t.plan || "—")}</td>
      <td class="small">${(t._count && t._count.hotels) || 0} / ${t.maxHotels || "∞"}</td>
      <td class="small">${(t._count && t._count.users) || 0} / ${t.maxUsers || "∞"}</td>
      <td class="small text-body-secondary">${t.expiresAt ? new Date(t.expiresAt).toLocaleDateString() : t.trialEndsAt ? `Trial ends ${new Date(t.trialEndsAt).toLocaleDateString()}` : "—"}</td>
      <td class="text-end">
        <div class="dropdown">
          <button class="btn btn-sm btn-link" data-bs-toggle="dropdown"><i class="bi bi-three-dots-vertical"></i></button>
          <ul class="dropdown-menu dropdown-menu-end">
            <li><a class="dropdown-item" href="/superadmin/tenant-detail.html?id=${t.id}"><i class="bi bi-eye me-2"></i>View Details</a></li>
            <li><a class="dropdown-item rms-impersonate" href="#" data-id="${t.id}"><i class="bi bi-box-arrow-in-right me-2"></i>Login as Owner</a></li>
            <li><hr class="dropdown-divider"></li>
            ${t.status === "suspended"
              ? `<li><a class="dropdown-item text-success rms-activate" href="#" data-id="${t.id}"><i class="bi bi-play me-2"></i>Activate</a></li>`
              : `<li><a class="dropdown-item text-warning rms-suspend" href="#" data-id="${t.id}"><i class="bi bi-pause me-2"></i>Suspend</a></li>`}
            <li><a class="dropdown-item text-danger rms-delete" href="#" data-id="${t.id}"><i class="bi bi-trash me-2"></i>Delete</a></li>
          </ul>
        </div>
      </td>
    </tr>`;
  }

  async function load() {
    const tbody = document.getElementById("sat-tbody");
    tbody.innerHTML = `<tr><td colspan="7" class="text-center text-body-secondary py-5">Loading…</td></tr>`;
    try {
      const res = await superAdminApi.getTenants({ page: state.page, limit: 20, search: state.search || undefined, status: state.status || undefined });
      const { tenants = [], total = 0, pages = 1 } = res.data.data;
      document.getElementById("sat-count").textContent = `${total} total tenants on the platform`;
      tbody.innerHTML = tenants.length ? tenants.map(rowHtml).join("") : `<tr><td colspan="7" class="text-center text-body-secondary py-5"><i class="bi bi-building fs-1 opacity-25 d-block mb-2"></i>No tenants found</td></tr>`;
      wireRowEvents();
      renderPagination(pages);
    } catch {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center text-danger py-5">Failed to load tenants</td></tr>`;
    }
  }

  function renderPagination(pages) {
    const wrap = document.getElementById("sat-pagination-wrap");
    if (pages <= 1) { wrap.classList.add("d-none"); return; }
    wrap.classList.remove("d-none");
    document.getElementById("sat-page-info").textContent = `Page ${state.page} of ${pages}`;
    document.getElementById("sat-page-prev").disabled = state.page === 1;
    document.getElementById("sat-page-next").disabled = state.page >= pages;
    document.getElementById("sat-page-prev").onclick = () => { state.page--; load(); };
    document.getElementById("sat-page-next").onclick = () => { state.page++; load(); };
  }

  function wireRowEvents() {
    document.querySelectorAll(".rms-impersonate").forEach(el => el.addEventListener("click", async (e) => {
      e.preventDefault();
      try {
        const res = await superAdminApi.impersonate(el.getAttribute("data-id"));
        const { token, user } = res.data.data;
        RMS.ui.toast.success(`Impersonating ${user.name}`);
        window.open(`/dashboard.html?impersonate_token=${encodeURIComponent(token)}`, "_blank");
      } catch { RMS.ui.toast.error("Failed to impersonate tenant"); }
    }));
    document.querySelectorAll(".rms-activate").forEach(el => el.addEventListener("click", async (e) => {
      e.preventDefault();
      try { await superAdminApi.activateTenant(el.getAttribute("data-id")); RMS.ui.toast.success("Tenant activated"); load(); }
      catch { RMS.ui.toast.error("Failed to activate tenant"); }
    }));
    document.querySelectorAll(".rms-suspend").forEach(el => el.addEventListener("click", (e) => {
      e.preventDefault();
      suspendId = el.getAttribute("data-id");
      document.getElementById("sat-suspend-reason").value = "";
      suspendModal.show();
    }));
    document.querySelectorAll(".rms-delete").forEach(el => el.addEventListener("click", async (e) => {
      e.preventDefault();
      const ok = await RMS.ui.confirm("This action is permanent. All tenant data will be erased.", { title: "Delete Tenant?", confirmLabel: "Delete Permanently", danger: true });
      if (!ok) return;
      try { await superAdminApi.deleteTenant(el.getAttribute("data-id")); RMS.ui.toast.success("Tenant deleted"); load(); }
      catch { RMS.ui.toast.error("Failed to delete tenant"); }
    }));
  }

  document.getElementById("sat-suspend-confirm").addEventListener("click", async () => {
    if (!suspendId) return;
    try {
      await superAdminApi.suspendTenant(suspendId, document.getElementById("sat-suspend-reason").value);
      RMS.ui.toast.success("Tenant suspended");
      suspendModal.hide();
      load();
    } catch { RMS.ui.toast.error("Failed to suspend tenant"); }
  });

  document.getElementById("sat-search").addEventListener("input", RMS.format.debounce((e) => { state.search = e.target.value; state.page = 1; load(); }, 350));
  document.getElementById("sat-status").addEventListener("change", (e) => { state.status = e.target.value; state.page = 1; load(); });
  document.getElementById("sat-refresh").addEventListener("click", load);

  load();
})();
