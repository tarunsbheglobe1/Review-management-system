(function () {
  const { escapeHtml, getInitials } = RMS.format;
  const { adminApi } = RMS.api;
  let activeTab = "overview";
  let userSearch = "";
  const loadedTabs = new Set();

  document.querySelectorAll("#admin-tabs button").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll("#admin-tabs button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    activeTab = btn.getAttribute("data-tab");
    ["overview", "users", "businesses", "logs"].forEach(t => document.getElementById(`admin-tab-${t}`).classList.toggle("d-none", t !== activeTab));
    loadTab(activeTab);
  }));

  function statCardHtml(icon, color, bg, label, value) {
    return `<div class="col-6 col-lg"><div class="card h-100"><div class="card-body">
      <div class="rms-stat-icon ${bg} mb-2"><i class="bi ${icon} ${color}"></i></div>
      <div class="fs-4 fw-bold">${value}</div><div class="small text-body-secondary">${label}</div>
    </div></div></div>`;
  }

  async function loadOverview() {
    try {
      const res = await adminApi.getStats();
      const s = res.data.data;
      document.getElementById("admin-stat-cards").innerHTML = [
        statCardHtml("bi-people", "text-primary", "bg-primary-subtle", "Total Users", s.totalUsers),
        statCardHtml("bi-building", "text-purple", "bg-primary-subtle", "Total Businesses", s.totalBusinesses),
        statCardHtml("bi-star", "text-warning", "bg-warning-subtle", "Total Reviews", s.totalReviews),
        statCardHtml("bi-currency-dollar", "text-success", "bg-success-subtle", "Monthly Revenue", `$${s.mrr}`),
        statCardHtml("bi-graph-up-arrow", "text-danger", "bg-danger-subtle", "Active Subscriptions", s.activeSubscriptions),
      ].join("");
    } catch {
      document.getElementById("admin-stat-cards").innerHTML = `<div class="col-12 text-danger small">Failed to load stats</div>`;
    }

    const health = [
      { label: "API Server", status: "operational", detail: "Responding in ~50ms" },
      { label: "Database", status: "operational", detail: "SQL Server 2022" },
      { label: "Redis Cache", status: "degraded", detail: "Redis offline — queues paused" },
      { label: "BullMQ Workers", status: "degraded", detail: "Waiting for Redis" },
      { label: "Socket.io", status: "operational", detail: "WebSocket gateway up" },
      { label: "Sync Job", status: "operational", detail: "Runs every 60 min" },
    ];
    document.getElementById("admin-health-cards").innerHTML = health.map(h => `
      <div class="col-sm-6 col-lg-4"><div class="card h-100"><div class="card-body d-flex align-items-start gap-2">
        <i class="bi ${h.status === "operational" ? "bi-check-circle text-success" : "bi-exclamation-circle text-warning"}"></i>
        <div class="flex-grow-1"><div class="small fw-medium">${h.label}</div><div class="text-body-secondary" style="font-size:.7rem">${h.detail}</div></div>
        <span class="badge ${h.status === "operational" ? "text-bg-success-subtle text-success-emphasis" : "text-bg-warning-subtle text-warning-emphasis"}" style="font-size:.6rem">${h.status}</span>
      </div></div></div>`).join("");

    const links = [
      { label: "View API Documentation", sub: "Swagger UI — /api/docs", href: `${RMS_CONFIG.API_URL}/docs`, external: true },
      { label: "API Health Check", sub: "GET /api/health", href: `${RMS_CONFIG.API_URL}/health`, external: true },
      { label: "Users Management", sub: "View all users", tab: "users" },
      { label: "Business Management", sub: "View all businesses", tab: "businesses" },
    ];
    document.getElementById("admin-quick-links").innerHTML = links.map((l, i) => `
      <div class="col-sm-6"><button class="btn btn-light w-100 text-start d-flex align-items-center gap-3 p-3 rms-quick-link" data-idx="${i}">
        <div class="rms-stat-icon bg-primary-subtle"><i class="bi ${l.external ? "bi-box-arrow-up-right" : "bi-chevron-right"} text-purple"></i></div>
        <div class="flex-grow-1"><div class="small fw-medium">${l.label}</div><div class="text-body-secondary small">${l.sub}</div></div>
      </button></div>`).join("");
    document.querySelectorAll(".rms-quick-link").forEach(btn => btn.addEventListener("click", () => {
      const l = links[+btn.getAttribute("data-idx")];
      if (l.tab) document.querySelector(`#admin-tabs button[data-tab="${l.tab}"]`).click();
      else window.open(l.href, "_blank");
    }));
  }

  async function loadUsers() {
    const tbody = document.getElementById("admin-users-tbody");
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-body-secondary py-4">Loading…</td></tr>`;
    try {
      const res = await adminApi.getUsers(userSearch);
      const users = res.data.data || [];
      tbody.innerHTML = users.length ? users.map(u => `
        <tr>
          <td><div class="d-flex align-items-center gap-2"><div class="avatar-circle" style="background:linear-gradient(135deg,#a78bfa,#7c3aed)">${getInitials(u.name)}</div><div><div class="small fw-medium">${escapeHtml(u.name)}</div><div class="text-body-secondary" style="font-size:.7rem">${escapeHtml(u.email)}</div></div></div></td>
          <td><span class="badge text-bg-primary-subtle text-primary-emphasis">${escapeHtml(u.role)}</span></td>
          <td><span class="small ${u.isActive ? "text-success" : "text-danger"}"><i class="bi bi-circle-fill" style="font-size:.5rem"></i> ${u.isActive ? "Active" : "Inactive"}</span></td>
          <td class="small text-body-secondary">${new Date(u.createdAt).toLocaleDateString()}</td>
          <td class="small text-body-secondary">${u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "Never"}</td>
        </tr>`).join("") : `<tr><td colspan="5" class="text-center text-body-secondary py-4">No users found</td></tr>`;
    } catch {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center text-danger py-4">Failed to load users</td></tr>`;
    }
  }

  async function loadBusinesses() {
    const tbody = document.getElementById("admin-biz-tbody");
    tbody.innerHTML = `<tr><td colspan="4" class="text-center text-body-secondary py-4">Loading…</td></tr>`;
    try {
      const res = await adminApi.getBusinesses();
      const businesses = res.data.data || [];
      tbody.innerHTML = businesses.length ? businesses.map(b => {
        const sub = b.subscriptions && b.subscriptions[0];
        return `<tr>
          <td><div class="d-flex align-items-center gap-2"><div class="avatar-circle" style="background:linear-gradient(135deg,#f59e0b,#ea580c)">${b.name.charAt(0).toUpperCase()}</div><div><div class="small fw-medium">${escapeHtml(b.name)}</div><div class="text-body-secondary" style="font-size:.7rem">/${escapeHtml(b.slug)}</div></div></div></td>
          <td class="small">${sub ? escapeHtml(sub.plan.name) : "—"}</td>
          <td><span class="small ${b.isActive ? "text-success" : "text-danger"}"><i class="bi bi-circle-fill" style="font-size:.5rem"></i> ${b.isActive ? "Active" : "Inactive"}</span></td>
          <td class="small text-body-secondary">${new Date(b.createdAt).toLocaleDateString()}</td>
        </tr>`;
      }).join("") : `<tr><td colspan="4" class="text-center text-body-secondary py-4">No businesses found</td></tr>`;
    } catch {
      tbody.innerHTML = `<tr><td colspan="4" class="text-center text-danger py-4">Failed to load businesses</td></tr>`;
    }
  }

  async function loadLogs() {
    const tbody = document.getElementById("admin-logs-tbody");
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-body-secondary py-4">Loading…</td></tr>`;
    try {
      const res = await adminApi.getAuditLogs();
      const logs = res.data.data || [];
      tbody.innerHTML = logs.length ? logs.map(log => `
        <tr>
          <td><span class="badge text-bg-primary-subtle text-primary-emphasis">${escapeHtml(log.action)}</span></td>
          <td>${escapeHtml(log.entityType)}${log.entityId ? ` <span class="text-body-secondary">#${log.entityId.slice(0, 8)}</span>` : ""}</td>
          <td class="text-body-secondary">${log.userId ? log.userId.slice(0, 8) : "system"}</td>
          <td class="text-body-secondary font-monospace">${escapeHtml(log.ipAddress || "—")}</td>
          <td class="text-body-secondary">${new Date(log.createdAt).toLocaleString()}</td>
        </tr>`).join("") : `<tr><td colspan="5" class="text-center text-body-secondary py-4">No audit logs yet — activity will appear here once users take actions</td></tr>`;
    } catch {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center text-danger py-4">Failed to load audit logs</td></tr>`;
    }
  }

  function loadTab(tab) {
    if (tab === "overview") loadOverview();
    else if (tab === "users") loadUsers();
    else if (tab === "businesses" && !loadedTabs.has("businesses")) { loadedTabs.add("businesses"); loadBusinesses(); }
    else if (tab === "logs" && !loadedTabs.has("logs")) { loadedTabs.add("logs"); loadLogs(); }
  }

  document.getElementById("admin-user-search").addEventListener("input", RMS.format.debounce(() => { userSearch = document.getElementById("admin-user-search").value; loadUsers(); }, 350));

  loadOverview();
})();
