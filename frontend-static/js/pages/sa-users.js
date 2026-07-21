(function () {
  const { escapeHtml, getInitials, debounce } = RMS.format;
  const { superAdminApi } = RMS.api;
  let search = "";
  const loadedUsers = {};

  function cardHtml(t) {
    return `
      <div class="card mb-2 rms-tenant-card" data-id="${t.id}">
        <button class="btn btn-light w-100 text-start d-flex align-items-center justify-content-between p-3 rms-tenant-toggle">
          <div class="d-flex align-items-center gap-2">
            <div class="rms-stat-icon bg-primary-subtle"><i class="bi bi-people text-purple"></i></div>
            <div><div class="fw-semibold small">${escapeHtml(t.name)}</div><div class="text-body-secondary small">${escapeHtml(t.email)}</div></div>
          </div>
          <div class="d-flex align-items-center gap-2">
            <span class="text-body-secondary small">${(t._count && t._count.users) || 0} users</span>
            <i class="bi bi-chevron-down"></i>
          </div>
        </button>
        <div class="collapse" id="tenant-users-${t.id}"><div class="card-body border-top" id="tenant-users-body-${t.id}"></div></div>
      </div>`;
  }

  async function toggleTenant(id) {
    const collapseEl = document.getElementById(`tenant-users-${id}`);
    const bsCollapse = bootstrap.Collapse.getOrCreateInstance(collapseEl, { toggle: false });
    const isShown = collapseEl.classList.contains("show");
    if (isShown) { bsCollapse.hide(); return; }
    bsCollapse.show();
    if (loadedUsers[id]) return;
    loadedUsers[id] = true;
    const body = document.getElementById(`tenant-users-body-${id}`);
    body.innerHTML = `<div class="text-center text-body-secondary small py-2">Loading…</div>`;
    try {
      const res = await superAdminApi.getTenantUsers(id);
      const users = (res.data.data && res.data.data.users) || [];
      body.innerHTML = users.length ? `<div class="table-responsive"><table class="table table-sm mb-0">
        <thead class="small text-uppercase text-body-secondary"><tr><th>Name</th><th>Email</th><th>Role</th><th>Last Login</th></tr></thead>
        <tbody>${users.map(u => `<tr>
          <td><div class="d-flex align-items-center gap-2"><div class="avatar-circle" style="width:1.5rem;height:1.5rem;font-size:.6rem">${getInitials(u.name)}</div><span class="small">${escapeHtml(u.name)}</span></div></td>
          <td class="small text-body-secondary">${escapeHtml(u.email)}</td>
          <td><span class="badge text-bg-secondary text-capitalize" style="font-size:.65rem">${escapeHtml(u.role)}</span></td>
          <td class="small text-body-secondary">${u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "Never"}</td>
        </tr>`).join("")}</tbody>
      </table></div>` : `<p class="text-body-secondary small text-center py-2 mb-0">No users in this tenant</p>`;
    } catch {
      body.innerHTML = `<p class="text-danger small text-center py-2 mb-0">Failed to load users</p>`;
    }
  }

  async function load() {
    const list = document.getElementById("sau-list");
    list.innerHTML = Array.from({ length: 4 }).map(() => `<div class="rms-skeleton mb-2" style="height:64px"></div>`).join("");
    try {
      const res = await superAdminApi.getTenants({ page: 1, limit: 50, search: search || undefined });
      const tenants = res.data.data.tenants || [];
      if (tenants.length === 0) { list.innerHTML = `<div class="text-center text-body-secondary py-5"><i class="bi bi-people fs-1 opacity-25 d-block mb-2"></i>No tenants found</div>`; return; }
      list.innerHTML = tenants.map(cardHtml).join("");
      list.querySelectorAll(".rms-tenant-toggle").forEach(btn => btn.addEventListener("click", () => toggleTenant(btn.closest(".rms-tenant-card").getAttribute("data-id"))));
    } catch {
      list.innerHTML = `<div class="text-center text-danger py-5">Failed to load tenants</div>`;
    }
  }

  document.getElementById("sau-search").addEventListener("input", debounce((e) => { search = e.target.value; load(); }, 350));
  document.getElementById("sau-refresh").addEventListener("click", load);

  load();
})();
