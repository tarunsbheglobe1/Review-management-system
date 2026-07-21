// Builds + injects the sidebar/navbar chrome for every protected page.
// Reads `data-shell` ("tenant" | "superadmin") off <body> to pick which
// chrome + auth namespace applies. Runs the auth guard first — nothing else
// executes if it fails (guard() already redirects).
(function () {
  const { escapeHtml, getInitials, formatRelativeTime } = RMS.format;

  const TENANT_CHANNEL_ITEMS = [
    { label: "Google", href: "/reviews.html", icon: "bi-star", key: "google" },
    { label: "Booking.com", href: "/ota/booking/index.html", icon: "bi-globe2", key: "booking" },
    { label: "Expedia", href: "/ota/expedia.html", icon: "bi-globe2", key: "expedia" },
    { label: "Agoda", href: "/ota/agoda.html", icon: "bi-globe2", key: "agoda" },
    { label: "TripAdvisor", href: "/ota/tripadvisor.html", icon: "bi-globe2", key: "tripadvisor" },
    { label: "Airbnb", href: "/ota/airbnb.html", icon: "bi-globe2", key: "airbnb" },
  ];

  const TENANT_NAV = [
    { label: "Dashboard", href: "/dashboard.html", icon: "bi-speedometer2" },
    { label: "Channels", icon: "bi-globe2", children: TENANT_CHANNEL_ITEMS, comingSoon: { label: "GoIbibo", icon: "bi-globe2" } },
    { label: "Automation", href: "/automation.html", icon: "bi-robot" },
    { label: "Analytics", href: "/analytics.html", icon: "bi-bar-chart" },
    { label: "Reports", href: "/reports.html", icon: "bi-file-earmark-text" },
    { label: "Settings", href: "/settings.html", icon: "bi-gear" },
  ];

  const SA_NAV = [
    { label: "Dashboard", href: "/superadmin/dashboard.html", icon: "bi-speedometer2" },
    { label: "Tenants", href: "/superadmin/tenants.html", icon: "bi-buildings" },
    { label: "Users", href: "/superadmin/users.html", icon: "bi-people" },
    { label: "Admins", href: "/superadmin/admins.html", icon: "bi-person-badge" },
    { label: "Channels", icon: "bi-globe2", children: [
      { label: "Channel Dashboard", href: "/superadmin/channels.html?view=dashboard" },
      { label: "Property Dashboard", href: "/superadmin/channels.html?view=mapping" },
    ] },
    { label: "Audit Logs", href: "/superadmin/audit.html", icon: "bi-journal-text" },
    { label: "Settings", href: "/superadmin/settings.html", icon: "bi-gear" },
  ];

  function isActive(href) {
    if (!href) return false;
    const path = href.split("?")[0];
    return location.pathname === path;
  }

  function renderNavItem(item, suffix) {
    if (item.children) {
      const childActive = item.children.some(c => isActive(c.href));
      const collapseId = "nav-collapse-" + item.label.replace(/\s+/g, "-") + suffix;
      let childrenHtml = item.children.map(c => `
        <a href="${c.href}" class="nav-link rms-child ${isActive(c.href) ? "active" : ""}">
          <i class="bi ${c.icon || "bi-dot"}"></i><span>${escapeHtml(c.label)}</span>
        </a>`).join("");
      if (item.comingSoon) {
        childrenHtml += `
          <span class="nav-link rms-child disabled" title="Coming soon">
            <i class="bi ${item.comingSoon.icon}"></i><span>${escapeHtml(item.comingSoon.label)}</span>
            <span class="ms-auto badge text-bg-secondary" style="font-size:.6rem">Soon</span>
          </span>`;
      }
      return `
        <div>
          <a href="#${collapseId}" data-bs-toggle="collapse" class="nav-link ${childActive ? "active" : ""}" role="button">
            <i class="bi ${item.icon}"></i><span>${escapeHtml(item.label)}</span>
            <i class="bi bi-chevron-down ms-auto small"></i>
          </a>
          <div class="collapse ${childActive ? "show" : ""} ps-3 ms-2 border-start border-secondary-subtle" id="${collapseId}">
            ${childrenHtml}
          </div>
        </div>`;
    }
    return `<a href="${item.href}" class="nav-link ${isActive(item.href) ? "active" : ""}">
      <i class="bi ${item.icon}"></i><span>${escapeHtml(item.label)}</span>
    </a>`;
  }

  function sidebarHtml(navItems, brand, suffix) {
    suffix = suffix || "";
    return `
      <div class="d-flex align-items-center gap-2 px-3 py-3 border-bottom border-secondary-subtle">
        ${brand.logoUrl
          ? `<img src="${brand.logoUrl}" class="rounded" style="width:2rem;height:2rem;object-fit:cover" alt="">`
          : `<div class="d-flex align-items-center justify-content-center rounded" style="width:2rem;height:2rem;background:linear-gradient(135deg,#60a5fa,#8b5cf6)"><i class="bi bi-star-fill text-white"></i></div>`}
        <div class="overflow-hidden">
          <div class="fw-bold text-white text-truncate" style="font-size:.85rem">${escapeHtml(brand.appName || "eGlobe Reviews")}</div>
          <div class="text-uppercase text-truncate" style="font-size:.6rem;letter-spacing:.08em;color:rgba(255,255,255,.35)">Management System</div>
        </div>
      </div>
      <nav class="flex-grow-1 overflow-auto px-2 py-3 d-flex flex-column gap-1">
        ${navItems.map(item => renderNavItem(item, suffix)).join("")}
      </nav>
      <div class="border-top border-secondary-subtle p-2" id="rms-sidebar-user${suffix}"></div>`;
  }

  function sidebarUserHtml(name, email, onLogoutId) {
    return `
      <div class="d-flex align-items-center gap-2 px-2 py-2">
        <div class="avatar-circle">${getInitials(name || "Admin")}</div>
        <div class="overflow-hidden flex-grow-1">
          <div class="text-white text-truncate" style="font-size:.8rem">${escapeHtml(name || "Admin User")}</div>
          <div class="text-truncate" style="font-size:.7rem;color:rgba(255,255,255,.4)">${escapeHtml(email || "")}</div>
        </div>
        <button id="${onLogoutId}" class="btn btn-sm btn-link text-secondary p-1" title="Logout"><i class="bi bi-box-arrow-right"></i></button>
      </div>`;
  }

  function mount(selector, html) {
    const el = document.querySelector(selector);
    if (el) el.innerHTML = html;
  }

  function buildOffcanvasWrapper(sidebarInnerHtml, id) {
    return `
      <div class="offcanvas offcanvas-start text-bg-dark rms-sidebar" tabindex="-1" id="${id}" style="width:240px">
        <div class="d-flex flex-column h-100">${sidebarInnerHtml}</div>
      </div>`;
  }

  function pageHeaderHtml(title, desc) {
    return `
      <div>
        <h1 class="h5 fw-semibold mb-0">${escapeHtml(title)}</h1>
        ${desc ? `<div class="text-body-secondary small d-none d-sm-block">${escapeHtml(desc)}</div>` : ""}
      </div>`;
  }

  async function initTenantShell() {
    const nav = TENANT_NAV;
    let brand = { appName: "eGlobe Reviews" };
    try { brand = (await RMS.api.brandingApi.get()).data.data || brand; } catch {}

    mount("#rms-sidebar-inner", sidebarHtml(nav, brand, ""));
    mount("#rms-sidebar-inner-mobile", sidebarHtml(nav, brand, "-mobile"));

    const user = RMS.auth.tenant.getUser();
    ["#rms-sidebar-user", "#rms-sidebar-user-mobile"].forEach(sel => mount(sel, sidebarUserHtml(user && user.name, user && user.email, sel.includes("mobile") ? "rms-logout-mobile" : "rms-logout")));

    // Fail-closed channel visibility: a channel with no confirmed-active
    // status stays hidden — matches Sidebar.tsx's `visibleChannelItems`.
    try {
      const status = (await RMS.api.channelsApi.getStatus()).data.data || {};
      document.querySelectorAll("[data-channel-key]").forEach(el => {
        if (!status[el.getAttribute("data-channel-key")]) el.remove();
      });
    } catch {}
    // channel-key filtering needs the anchors tagged — patch after render
    // (kept separate from renderNavItem to avoid over-complicating that fn)
    document.querySelectorAll(".rms-sidebar a.rms-child").forEach(a => {
      const match = TENANT_CHANNEL_ITEMS.find(c => a.getAttribute("href") === c.href);
      if (match) a.setAttribute("data-channel-key", match.key);
    });

    const title = document.body.dataset.pageTitle || "eGlobe Reviews";
    const desc = document.body.dataset.pageDesc || "";
    mount("#rms-navbar-title", pageHeaderHtml(title, desc));

    wireLogout("rms-logout", RMS.auth.tenant);
    wireLogout("rms-logout-mobile", RMS.auth.tenant);
    wireThemeToggle();
    wireSearch();
    wireSyncButton();
    wireNotifications();
    wirePropertySwitcher();
  }

  async function initSuperAdminShell() {
    mount("#rms-sidebar-inner", sidebarHtml(SA_NAV, { appName: "eGlobe Admin" }, ""));
    mount("#rms-sidebar-inner-mobile", sidebarHtml(SA_NAV, { appName: "eGlobe Admin" }, "-mobile"));

    let sa = RMS.auth.superadmin.getUser();
    ["#rms-sidebar-user", "#rms-sidebar-user-mobile"].forEach(sel => mount(sel, sidebarUserHtml(sa && sa.name, sa && sa.email, sel.includes("mobile") ? "rms-logout-mobile" : "rms-logout")));

    const title = document.body.dataset.pageTitle || "Super Admin";
    const desc = document.body.dataset.pageDesc || "";
    mount("#rms-navbar-title", pageHeaderHtml(title, desc));

    wireLogout("rms-logout", RMS.auth.superadmin);
    wireLogout("rms-logout-mobile", RMS.auth.superadmin);
    wireThemeToggle();
  }

  function wireLogout(btnId, ns) {
    const btn = document.getElementById(btnId);
    if (btn) btn.addEventListener("click", () => {
      ns.logout();
      RMS.ui.toast.success("Logged out successfully");
      setTimeout(() => location.href = ns === RMS.auth.tenant ? "/login.html" : "/superadmin/login.html", 400);
    });
  }

  function wireThemeToggle() {
    const btn = document.getElementById("rms-theme-toggle");
    if (!btn) return;
    const root = document.documentElement;
    const saved = localStorage.getItem("rms-theme");
    if (saved) root.setAttribute("data-bs-theme", saved);
    btn.addEventListener("click", () => {
      const next = root.getAttribute("data-bs-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-bs-theme", next);
      localStorage.setItem("rms-theme", next);
    });
  }

  function wireSearch() {
    const input = document.getElementById("rms-search-input");
    if (!input) return;
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && input.value.trim()) {
        location.href = "/reviews.html?search=" + encodeURIComponent(input.value.trim());
      }
    });
  }

  function wireSyncButton() {
    const btn = document.getElementById("rms-sync-btn");
    if (!btn) return;
    btn.addEventListener("click", async () => {
      const icon = btn.querySelector("i");
      icon.classList.add("rms-spin");
      try {
        const res = await RMS.api.googleApi.syncReviews();
        const count = (res.data && res.data.data && res.data.data.newReviews) || 0;
        RMS.ui.toast.success("Reviews synced!", `${count} new review${count !== 1 ? "s" : ""} fetched from Google.`);
      } catch (err) {
        const msg = (err.response && err.response.data && err.response.data.error) || "Could not sync. Check your Google connection in Settings.";
        RMS.ui.toast.error("Sync failed", msg);
      } finally {
        setTimeout(() => icon.classList.remove("rms-spin"), 1200);
      }
    });
  }

  async function wirePropertySwitcher() {
    const wrap = document.getElementById("rms-property-switcher");
    if (!wrap) return;
    try {
      const r = await RMS.api.propertiesApi.getAll();
      const { properties = [], activeId, businessName } = r.data.data || {};
      const active = properties.find(p => p.id === activeId);
      const displayName = (active && active.name) || businessName;
      if (!displayName) return;
      wrap.classList.remove("d-none");
      wrap.innerHTML = `
        <button class="btn btn-sm btn-link text-decoration-none text-body d-flex align-items-center gap-1" ${properties.length > 1 ? 'data-bs-toggle="dropdown"' : ""}>
          <i class="bi bi-building text-primary"></i>
          <span class="small fw-medium text-truncate" style="max-width:140px">${escapeHtml(displayName)}</span>
          ${properties.length > 1 ? '<i class="bi bi-chevron-down small"></i>' : ""}
        </button>
        ${properties.length > 1 ? `<ul class="dropdown-menu">${properties.map(p => `
          <li><a class="dropdown-item d-flex align-items-center gap-2 rms-activate-property" href="#" data-id="${p.id}">
            <i class="bi bi-building ${p.id === activeId ? "text-primary" : "text-body-secondary"}"></i>
            <span>${escapeHtml(p.name)}${p.city ? ` <span class="text-body-secondary small">(${escapeHtml(p.city)})</span>` : ""}</span>
            ${p.id === activeId ? '<i class="bi bi-check2 ms-auto text-primary"></i>' : ""}
          </a></li>`).join("")}</ul>` : ""}`;
      wrap.querySelectorAll(".rms-activate-property").forEach(a => a.addEventListener("click", async (e) => {
        e.preventDefault();
        const id = a.getAttribute("data-id");
        await RMS.api.propertiesApi.activate(id);
        RMS.ui.toast.success(`Switched to "${a.textContent.trim()}"`);
        setTimeout(() => location.reload(), 500);
      }));
    } catch {}
  }

  async function wireNotifications() {
    const bell = document.getElementById("rms-notif-bell");
    if (!bell) return;
    async function refreshCount() {
      try {
        const r = await RMS.api.notificationsApi.getCount();
        const count = (r.data.data && r.data.data.count) || 0;
        const badge = document.getElementById("rms-notif-badge");
        if (badge) {
          if (count > 0) { badge.textContent = count > 99 ? "99+" : count; badge.classList.remove("d-none"); }
          else badge.classList.add("d-none");
        }
      } catch {}
    }
    async function loadList() {
      const list = document.getElementById("rms-notif-list");
      if (!list) return;
      list.innerHTML = `<div class="text-center text-body-secondary py-4 small">Loading…</div>`;
      try {
        const r = await RMS.api.notificationsApi.getAll({ limit: 20 });
        const data = r.data.data;
        const items = (data && data.notifications) || data || [];
        if (!items.length) {
          list.innerHTML = `<div class="text-center text-body-secondary py-4 small"><i class="bi bi-bell fs-3 opacity-25 d-block mb-2"></i>No notifications yet</div>`;
          return;
        }
        list.innerHTML = items.map(n => `
          <div class="d-flex gap-2 px-3 py-2 border-bottom rms-notif-item ${!n.isRead ? "bg-primary-subtle bg-opacity-25" : ""}" data-id="${n.id}">
            <div class="flex-grow-1" style="cursor:pointer" data-action="read">
              <div class="small ${!n.isRead ? "fw-semibold" : ""}">${escapeHtml(n.title)}</div>
              <div class="small text-body-secondary text-truncate">${escapeHtml(n.message)}</div>
              <div class="text-body-secondary" style="font-size:.65rem">${formatRelativeTime(n.createdAt)}</div>
            </div>
            <button class="btn btn-sm btn-link text-danger p-0 align-self-start" data-action="delete" title="Delete"><i class="bi bi-trash"></i></button>
          </div>`).join("");
        list.querySelectorAll('[data-action="read"]').forEach(el => el.addEventListener("click", async () => {
          const id = el.closest(".rms-notif-item").getAttribute("data-id");
          await RMS.api.notificationsApi.markRead(id);
          loadList(); refreshCount();
        }));
        list.querySelectorAll('[data-action="delete"]').forEach(el => el.addEventListener("click", async () => {
          const id = el.closest(".rms-notif-item").getAttribute("data-id");
          await RMS.api.notificationsApi.delete(id);
          loadList(); refreshCount();
        }));
      } catch {
        list.innerHTML = `<div class="text-center text-danger py-4 small">Failed to load notifications</div>`;
      }
    }
    bell.addEventListener("click", loadList);
    const markAll = document.getElementById("rms-notif-mark-all");
    if (markAll) markAll.addEventListener("click", async () => {
      await RMS.api.notificationsApi.markAllRead();
      RMS.ui.toast.success("All notifications marked as read");
      loadList(); refreshCount();
    });
    refreshCount();
    setInterval(refreshCount, 30000);
  }

  function wireMobileOffcanvas() {
    const btn = document.getElementById("rms-mobile-menu-btn");
    const oc = document.getElementById("rms-mobile-offcanvas");
    if (btn && oc && window.bootstrap) {
      btn.addEventListener("click", () => bootstrap.Offcanvas.getOrCreateInstance(oc).show());
    }
  }

  document.addEventListener("DOMContentLoaded", async () => {
    const shellType = document.body.dataset.shell;
    const ns = shellType === "superadmin" ? RMS.auth.superadmin : RMS.auth.tenant;
    if (!ns.guard()) return;

    wireMobileOffcanvas();
    if (shellType === "superadmin") {
      await initSuperAdminShell();
    } else {
      await initTenantShell();
    }
    document.body.classList.remove("rms-hidden");
    document.dispatchEvent(new CustomEvent("rms:shell-ready"));
  });
})();
