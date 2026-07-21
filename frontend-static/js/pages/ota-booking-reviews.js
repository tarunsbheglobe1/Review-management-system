(function () {
  const { escapeHtml, truncateText, debounce } = RMS.format;
  const { bookingComApi, propertiesApi } = RMS.api;

  const state = { search: "", hotelId: "", score: "all", country: "all", language: "all", replyStatus: "all", page: 1 };

  function scoreColor(s) { return s >= 8 ? "text-success" : s >= 5 ? "text-warning" : "text-danger"; }

  function rowHtml(r) {
    return `<tr>
      <td class="text-nowrap">${new Date(r.createdTimestamp).toLocaleDateString()}</td>
      <td class="fw-medium">${escapeHtml(r.guestName)}${r.isGenius ? ' <span class="badge text-bg-primary-subtle text-primary-emphasis" style="font-size:.6rem">Genius</span>' : ""}</td>
      <td>${escapeHtml(r.reservationId || "-")}</td>
      <td>${escapeHtml(r.countryCode || "-")}</td>
      <td>${escapeHtml(r.languageCode || "-")}</td>
      <td class="fw-semibold ${scoreColor(r.overallScore)}">${r.overallScore}/10</td>
      <td class="text-truncate" style="max-width:140px">${escapeHtml(r.headline || "-")}</td>
      <td class="text-truncate" style="max-width:140px">${escapeHtml(r.positiveReview || "-")}</td>
      <td class="text-truncate" style="max-width:140px">${escapeHtml(r.negativeReview || "-")}</td>
      <td><span class="badge rounded-pill ${r.isReplied ? "text-bg-success-subtle text-success-emphasis" : "text-bg-warning-subtle text-warning-emphasis"}">${r.isReplied ? "Replied" : "Not replied"}</span></td>
      <td><a href="/ota/booking/review-detail.html?id=${r.id}" class="text-decoration-none small">${!r.isReplied ? '<i class="bi bi-chat-dots me-1"></i>Reply' : '<i class="bi bi-eye me-1"></i>View'}</a></td>
    </tr>`;
  }

  async function loadProperties() {
    try {
      const r = await propertiesApi.getAll();
      const { properties = [] } = r.data.data || {};
      const sel = document.getElementById("bkr-filter-hotel");
      properties.forEach(p => { const o = document.createElement("option"); o.value = p.id; o.textContent = p.name; sel.appendChild(o); });
    } catch {}
  }

  function populateSelectOnce(id, values) {
    const sel = document.getElementById(id);
    const existing = new Set(Array.from(sel.options).map(o => o.value));
    values.forEach(v => { if (!existing.has(v)) { const o = document.createElement("option"); o.value = v; o.textContent = v; sel.appendChild(o); } });
  }

  async function load() {
    const tbody = document.getElementById("bkr-tbody");
    tbody.innerHTML = `<tr><td colspan="11" class="text-center text-body-secondary py-5">Loading…</td></tr>`;
    try {
      const res = await bookingComApi.getReviews({
        page: state.page, limit: 20,
        search: state.search || undefined, hotelId: state.hotelId || undefined,
        score: state.score !== "all" ? state.score : undefined,
        country: state.country !== "all" ? state.country : undefined,
        language: state.language !== "all" ? state.language : undefined,
        replyStatus: state.replyStatus !== "all" ? state.replyStatus : undefined,
      });
      const { reviews = [], total = 0, totalPages = 1, filterValues = { countries: [], languages: [] } } = res.data.data;
      document.getElementById("bkr-count").textContent = `${total} review${total !== 1 ? "s" : ""}`;
      populateSelectOnce("bkr-filter-country", filterValues.countries || []);
      populateSelectOnce("bkr-filter-language", filterValues.languages || []);
      if (document.getElementById("bkr-filter-score").options.length <= 1) {
        [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].forEach(s => { const o = document.createElement("option"); o.value = String(s); o.textContent = s + "+"; document.getElementById("bkr-filter-score").appendChild(o); });
      }
      tbody.innerHTML = reviews.length ? reviews.map(rowHtml).join("") : `<tr><td colspan="11" class="text-center text-body-secondary py-5">No reviews found</td></tr>`;
      renderPagination(totalPages);
    } catch {
      tbody.innerHTML = `<tr><td colspan="11" class="text-center text-danger py-5">Failed to load reviews</td></tr>`;
    }
  }

  function renderPagination(totalPages) {
    const wrap = document.getElementById("bkr-pagination-wrap");
    if (totalPages <= 1) { wrap.classList.add("d-none"); return; }
    wrap.classList.remove("d-none");
    document.getElementById("bkr-page-info").textContent = `Page ${state.page} of ${totalPages}`;
    document.getElementById("bkr-page-prev").disabled = state.page === 1;
    document.getElementById("bkr-page-next").disabled = state.page === totalPages;
    document.getElementById("bkr-page-prev").onclick = () => { state.page = Math.max(1, state.page - 1); load(); };
    document.getElementById("bkr-page-next").onclick = () => { state.page = Math.min(totalPages, state.page + 1); load(); };
  }

  document.getElementById("bkr-refresh").addEventListener("click", load);
  document.getElementById("bkr-toggle-filters").addEventListener("click", () => document.getElementById("bkr-filters-panel").classList.toggle("d-none"));
  document.getElementById("bkr-search").addEventListener("input", debounce((e) => { state.search = e.target.value; state.page = 1; load(); }, 350));
  document.getElementById("bkr-filter-hotel").addEventListener("change", (e) => { state.hotelId = e.target.value; state.page = 1; load(); });
  document.getElementById("bkr-filter-score").addEventListener("change", (e) => { state.score = e.target.value; state.page = 1; load(); });
  document.getElementById("bkr-filter-country").addEventListener("change", (e) => { state.country = e.target.value; state.page = 1; load(); });
  document.getElementById("bkr-filter-language").addEventListener("change", (e) => { state.language = e.target.value; state.page = 1; load(); });
  document.getElementById("bkr-filter-replystatus").addEventListener("change", (e) => { state.replyStatus = e.target.value; state.page = 1; load(); });

  document.querySelectorAll(".rms-export").forEach(el => el.addEventListener("click", async (e) => {
    e.preventDefault();
    const fmt = el.getAttribute("data-fmt");
    try {
      const res = await bookingComApi.export(fmt, { hotelId: state.hotelId || undefined, search: state.search || undefined });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a"); a.href = url; a.download = `booking-reviews-${Date.now()}.${fmt}`; a.click();
      URL.revokeObjectURL(url);
      RMS.ui.toast.success("Export ready");
    } catch { RMS.ui.toast.error("Export failed"); }
  }));

  function triggerSync(full) {
    RMS.bookingSync.start(state.hotelId, full,
      (progress) => { document.getElementById("bkr-sync-progress").innerHTML = RMS.bookingSync.progressHtml(progress); },
      () => { document.getElementById("bkr-sync-progress").innerHTML = ""; load(); }
    );
    document.getElementById("bkr-sync-progress").innerHTML = RMS.bookingSync.progressHtml(null);
  }
  document.getElementById("bkr-sync-latest").addEventListener("click", () => triggerSync(false));
  document.getElementById("bkr-sync-latest-2").addEventListener("click", (e) => { e.preventDefault(); triggerSync(false); });
  document.getElementById("bkr-sync-all").addEventListener("click", (e) => { e.preventDefault(); triggerSync(true); });

  loadProperties();
  load();
})();
