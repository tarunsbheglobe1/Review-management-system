(function () {
  const { escapeHtml, formatRelativeTime, starRatingHtml, sentimentBadgeHtml } = RMS.format;
  const { notificationsApi } = RMS.api;

  const TYPE_CONFIG = {
    new_review: { icon: "bi-star", color: "text-warning", bg: "bg-warning-subtle" },
    negative_review: { icon: "bi-exclamation-circle", color: "text-danger", bg: "bg-danger-subtle" },
    reply_posted: { icon: "bi-chat-dots", color: "text-primary", bg: "bg-primary-subtle" },
    sync_complete: { icon: "bi-arrow-clockwise", color: "text-success", bg: "bg-success-subtle" },
    system: { icon: "bi-bell", color: "text-purple", bg: "bg-primary-subtle" },
  };

  let filter = "all";

  function rowHtml(n) {
    const cfg = TYPE_CONFIG[n.type] || TYPE_CONFIG.system;
    return `
      <div class="d-flex gap-3 p-3 rounded-3 border mb-2 rms-notif-row ${!n.isRead ? "bg-primary-subtle bg-opacity-10 border-primary-subtle" : ""}" data-id="${n.id}" style="cursor:pointer">
        <div class="rms-stat-icon ${cfg.bg} flex-shrink-0"><i class="bi ${cfg.icon} ${cfg.color}"></i></div>
        <div class="flex-grow-1 min-w-0" data-action="read">
          <div class="d-flex align-items-start justify-content-between gap-2">
            <span class="small ${!n.isRead ? "fw-semibold" : ""}">${escapeHtml(n.title)}</span>
            <span class="text-body-secondary flex-shrink-0" style="font-size:.7rem">${formatRelativeTime(n.createdAt)}</span>
          </div>
          <p class="text-body-secondary small mb-1">${escapeHtml(n.message)}</p>
          ${n.rating ? `<div class="d-flex align-items-center gap-2">${starRatingHtml(n.rating, 12)}${n.sentiment ? sentimentBadgeHtml(n.sentiment, true) : ""}</div>` : ""}
        </div>
        <div class="d-flex flex-column gap-1 flex-shrink-0">
          ${!n.isRead ? `<button class="btn btn-sm btn-link p-0 text-success" data-action="mark-read" title="Mark as read"><i class="bi bi-check2"></i></button>` : ""}
          <button class="btn btn-sm btn-link p-0 text-danger" data-action="delete" title="Delete"><i class="bi bi-trash"></i></button>
        </div>
      </div>`;
  }

  async function load() {
    const list = document.getElementById("notif-list");
    list.innerHTML = Array.from({ length: 5 }).map(() => `<div class="rms-skeleton mb-2" style="height:80px"></div>`).join("");
    try {
      const res = await notificationsApi.getAll({ limit: 50, unreadOnly: filter === "unread" });
      const { notifications = [], unreadCount = 0 } = res.data.data;
      document.getElementById("notif-subtitle").textContent = unreadCount > 0 ? `${unreadCount} unread notification${unreadCount !== 1 ? "s" : ""}` : "All caught up!";
      document.getElementById("notif-mark-all").classList.toggle("d-none", unreadCount === 0);

      if (notifications.length === 0) {
        list.innerHTML = `<div class="text-center py-5">
          <i class="bi bi-bell fs-1 text-body-secondary opacity-50 d-block mb-3"></i>
          <p class="fw-semibold mb-1">${filter === "unread" ? "No unread notifications" : "No notifications yet"}</p>
          <p class="text-body-secondary small">${filter === "unread" ? "You're all caught up! All notifications have been read." : "New review alerts and system updates will appear here."}</p>
          ${filter === "unread" ? `<button class="btn btn-sm btn-link" id="notif-view-all">View all notifications</button>` : ""}
        </div>`;
        const viewAll = document.getElementById("notif-view-all");
        if (viewAll) viewAll.addEventListener("click", () => setFilter("all"));
        return;
      }

      list.innerHTML = notifications.map(rowHtml).join("");
      list.querySelectorAll(".rms-notif-row").forEach(row => {
        const id = row.getAttribute("data-id");
        const readEl = row.querySelector('[data-action="read"]');
        if (readEl) readEl.addEventListener("click", () => markRead(id));
        const markReadBtn = row.querySelector('[data-action="mark-read"]');
        if (markReadBtn) markReadBtn.addEventListener("click", (e) => { e.stopPropagation(); markRead(id); });
        row.querySelector('[data-action="delete"]').addEventListener("click", (e) => { e.stopPropagation(); del(id); });
      });
    } catch {
      list.innerHTML = `<div class="text-center text-danger py-5">Failed to load notifications</div>`;
    }
  }

  async function markRead(id) { await notificationsApi.markRead(id); load(); }
  async function del(id) { await notificationsApi.delete(id); RMS.ui.toast.success("Notification deleted"); load(); }

  function setFilter(f) {
    filter = f;
    document.querySelectorAll("[data-filter]").forEach(b => b.classList.toggle("active", b.getAttribute("data-filter") === f));
    load();
  }
  document.querySelectorAll("[data-filter]").forEach(btn => btn.addEventListener("click", () => setFilter(btn.getAttribute("data-filter"))));

  document.getElementById("notif-mark-all").addEventListener("click", async () => {
    await notificationsApi.markAllRead();
    RMS.ui.toast.success("All notifications marked as read");
    load();
  });

  load();
})();
