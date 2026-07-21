(function () {
  const { escapeHtml, getInitials } = RMS.format;
  const { superAdminApi } = RMS.api;
  const RANGES = { "7d": "Last 7 Days", "15d": "Last 15 Days", thisMonth: "This Month", lastMonth: "Last Month", thisYear: "This Year", lastYear: "Last Year", all: "All Time" };
  let range = "7d";

  function widgetHtml(title, value, color, sub, href) {
    const inner = `<div class="card-body">
      <div class="d-flex align-items-start justify-content-between">
        <div><div class="small text-body-secondary mb-1">${title}</div><div class="fs-3 fw-bold ${color}">${value}</div>${sub ? `<div class="text-body-secondary" style="font-size:.7rem">${sub}</div>` : ""}</div>
      </div>
    </div>`;
    return href ? `<a href="${href}" class="text-decoration-none"><div class="card h-100 card-hover">${inner}</div></a>` : `<div class="card h-100">${inner}</div>`;
  }

  function statusBadge(status) {
    const map = { active: "text-bg-success-subtle text-success-emphasis", trial: "text-bg-warning-subtle text-warning-emphasis", suspended: "text-bg-danger-subtle text-danger-emphasis" };
    return `<span class="badge rounded-pill ${map[status] || "text-bg-secondary-subtle text-secondary-emphasis"}" style="font-size:.65rem">${escapeHtml(status)}</span>`;
  }

  async function load() {
    let d = {};
    try { d = (await superAdminApi.getDashboard({ range })).data.data || {}; } catch {}
    document.getElementById("sad-range-label").textContent = `· ${(d.range && d.range.label) || RANGES[range]}`;

    document.getElementById("sad-tenant-stats").innerHTML = [
      widgetHtml("Total Tenants", (d.tenants && d.tenants.total) || 0, "text-purple", `+${(d.tenants && d.tenants.newInRange) || 0} ${(d.range && d.range.label) || ""}`, "/superadmin/tenants.html"),
      widgetHtml("Active", (d.tenants && d.tenants.active) || 0, "text-success"),
      widgetHtml("On Trial", (d.tenants && d.tenants.trial) || 0, "text-warning"),
      widgetHtml("Suspended", (d.tenants && d.tenants.suspended) || 0, "text-danger"),
      widgetHtml("Expired", (d.tenants && d.tenants.expired) || 0, "text-orange"),
    ].map(h => `<div class="col-6 col-md-4 col-lg">${h}</div>`).join("");

    const ch = (d.reviews && d.reviews.channels) || {};
    const rch = (d.replies && d.replies.channels) || {};
    document.getElementById("sad-platform-stats").innerHTML = [
      widgetHtml("New Users", (d.users && d.users.newInRange) || 0, "text-primary", `${(d.users && d.users.total) || 0} total`, "/superadmin/users.html"),
      widgetHtml("Reviews", (d.reviews && d.reviews.inRange) || 0, "text-warning", `${(d.reviews && d.reviews.total) || 0} total · Google ${(ch.google && ch.google.inRange) || 0} · Booking.com ${(ch.booking && ch.booking.inRange) || 0} · Expedia ${(ch.expedia && ch.expedia.inRange) || 0}`),
      widgetHtml("Replies Sent", (d.replies && d.replies.inRange) || 0, "text-purple", `${(d.replies && d.replies.total) || 0} total · Google ${(rch.google && rch.google.inRange) || 0} · Booking.com ${(rch.booking && rch.booking.inRange) || 0}`),
      widgetHtml("Revenue", `$${((d.revenue && d.revenue.inRange) || 0).toFixed(2)}`, "text-success", `$${((d.revenue && d.revenue.total) || 0).toFixed(2)} total`),
    ].map(h => `<div class="col-6 col-lg-3">${h}</div>`).join("");

    const recentTenants = d.recentTenants || [];
    document.getElementById("sad-recent-tenants").innerHTML = recentTenants.length ? recentTenants.slice(0, 5).map(t => `
      <div class="d-flex align-items-center justify-content-between mb-2">
        <div><a href="/superadmin/tenant-detail.html?id=${t.id}" class="small fw-medium text-decoration-none">${escapeHtml(t.name)}</a><div class="text-body-secondary" style="font-size:.7rem">${escapeHtml(t.email)}</div></div>
        ${statusBadge(t.status)}
      </div>`).join("") : `<p class="text-body-secondary small text-center py-3">No tenants yet</p>`;

    const recentLogins = d.recentLogins || [];
    document.getElementById("sad-recent-logins").innerHTML = recentLogins.length ? recentLogins.slice(0, 8).map(u => `
      <div class="d-flex align-items-center justify-content-between py-2 border-bottom">
        <div class="d-flex align-items-center gap-2"><div class="avatar-circle" style="background:linear-gradient(135deg,#94a3b8,#475569)">${getInitials(u.name)}</div>
          <div><div class="small fw-medium">${escapeHtml(u.name)}</div><div class="text-body-secondary" style="font-size:.7rem">${escapeHtml(u.email)}</div></div></div>
        <div class="text-end"><div class="text-body-secondary small">${u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "Never"}</div><div class="text-body-secondary text-capitalize" style="font-size:.65rem">${escapeHtml(u.role)}</div></div>
      </div>`).join("") : `<p class="text-body-secondary small text-center py-3">No logins yet</p>`;
  }

  async function loadHealth() {
    try {
      const health = (await superAdminApi.getSystemHealth()).data.data || {};
      document.getElementById("sad-health-dot").innerHTML = `<span class="d-inline-block rounded-circle" style="width:8px;height:8px;background:${health.overall === "healthy" ? "#22c55e" : "#ef4444"}"></span>`;
      const checks = health.checks || {};
      let html = Object.entries(checks).map(([key, val]) => `
        <div class="d-flex align-items-center justify-content-between small mb-2">
          <span class="d-flex align-items-center gap-2"><span class="d-inline-block rounded-circle" style="width:6px;height:6px;background:${val.status === "healthy" ? "#22c55e" : "#ef4444"}"></span><span class="text-capitalize">${escapeHtml(key)}</span></span>
          <span class="text-body-secondary">${val.latencyMs !== undefined ? val.latencyMs + "ms " : ""}<span class="${val.status === "healthy" ? "text-success" : "text-danger"}">${escapeHtml(val.status)}</span></span>
        </div>`).join("");
      if (health.uptime !== undefined) {
        html += `<div class="d-flex justify-content-between small"><span class="text-body-secondary">Uptime</span><span>${Math.floor(health.uptime / 3600)}h ${Math.floor((health.uptime % 3600) / 60)}m</span></div>`;
      }
      document.getElementById("sad-health-body").innerHTML = html;
    } catch {}
  }

  document.getElementById("sad-range").addEventListener("change", (e) => { range = e.target.value; load(); });
  document.getElementById("sad-refresh").addEventListener("click", load);

  load();
  loadHealth();
  setInterval(load, 30000);
  setInterval(loadHealth, 60000);
})();
