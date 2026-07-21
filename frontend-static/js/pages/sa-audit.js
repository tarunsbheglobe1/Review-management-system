(function () {
  const { escapeHtml, debounce } = RMS.format;
  const { superAdminApi } = RMS.api;
  const state = { page: 1, search: "", actor: "" };

  function rowHtml(log) {
    const actorHtml = log.superAdmin
      ? `<span class="badge text-bg-danger-subtle text-danger-emphasis me-1" style="font-size:.6rem">SA</span><span class="small">${escapeHtml(log.superAdmin.name)}</span>`
      : log.user ? `<span class="small">${escapeHtml(log.user.name)}</span>` : `<span class="small text-body-secondary">System</span>`;
    return `<tr>
      <td><span class="font-monospace small text-bg-primary-subtle text-primary-emphasis px-2 py-0.5 rounded">${escapeHtml(log.action)}</span></td>
      <td><span class="text-capitalize">${escapeHtml(log.entityType)}</span>${log.entityId ? ` <span class="text-body-secondary" style="font-size:.7rem">#${log.entityId.slice(0, 8)}</span>` : ""}</td>
      <td class="text-body-secondary text-truncate" style="max-width:280px">${escapeHtml(log.description || "")}</td>
      <td>${actorHtml}</td>
      <td class="font-monospace text-body-secondary">${escapeHtml(log.ipAddress || "—")}</td>
      <td class="text-body-secondary">${new Date(log.createdAt).toLocaleString()}</td>
    </tr>`;
  }

  async function load() {
    const tbody = document.getElementById("saud-tbody");
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-body-secondary py-4">Loading…</td></tr>`;
    try {
      const res = await superAdminApi.getAuditLogs({ page: state.page, limit: 50, search: state.search || undefined, actor: state.actor || undefined });
      const { logs = [], total = 0, pages = 1 } = res.data.data;
      document.getElementById("saud-count").textContent = `${total} total log entries`;
      tbody.innerHTML = logs.length ? logs.map(rowHtml).join("") : `<tr><td colspan="6" class="text-center text-body-secondary py-5"><i class="bi bi-file-text fs-1 opacity-25 d-block mb-2"></i>No audit logs found</td></tr>`;
      const wrap = document.getElementById("saud-pagination-wrap");
      if (pages > 1) {
        wrap.classList.remove("d-none");
        document.getElementById("saud-page-info").textContent = `Page ${state.page} of ${pages}`;
        document.getElementById("saud-page-prev").disabled = state.page === 1;
        document.getElementById("saud-page-next").disabled = state.page >= pages;
        document.getElementById("saud-page-prev").onclick = () => { state.page--; load(); };
        document.getElementById("saud-page-next").onclick = () => { state.page++; load(); };
      } else wrap.classList.add("d-none");
    } catch {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center text-danger py-4">Failed to load audit logs</td></tr>`;
    }
  }

  document.getElementById("saud-search").addEventListener("input", debounce((e) => { state.search = e.target.value; state.page = 1; load(); }, 350));
  document.getElementById("saud-actor").addEventListener("change", (e) => { state.actor = e.target.value; state.page = 1; load(); });
  document.getElementById("saud-refresh").addEventListener("click", load);

  load();
})();
