// Shared page logic for the 4 near-identical OTA channel pages (Agoda,
// Airbnb, Expedia, TripAdvisor). Each page defines a small `OTA_CONFIG`
// object before loading this script (see agoda.html etc. for the shape).
(function () {
  const cfg = window.OTA_CONFIG;
  const { escapeHtml, truncateText } = RMS.format;
  const api = RMS.api[cfg.apiModule];

  let state = { search: "", replyStatus: "all", page: 1 };
  let reviewsById = new Map();
  let openReplyId = null;
  let generating = false;

  function ratingColorClass(r) {
    return r >= 4 ? "text-success" : r >= 3 ? "text-warning" : "text-danger";
  }

  function rowHtml(r) {
    const detail = cfg.hasTitle ? (r.title || "-") : (r.privateFeedback ? truncateText(r.privateFeedback, 60) : "-");
    const extra = cfg.hasStayDate
      ? (r.stayDate ? new Date(r.stayDate).toLocaleDateString() : "-")
      : (r.isRecommended === true ? "Recommended" : r.isRecommended === false ? "Not recommended" : "-");
    const canReply = r.isReplied || r.isEligibleForResponse;
    return `
      <tr class="rms-ota-row" data-id="${r.id}">
        <td class="text-nowrap">${new Date(r.submittedAt).toLocaleDateString()}</td>
        <td class="fw-medium">${escapeHtml(r.guestName)}</td>
        <td class="fw-semibold ${ratingColorClass(r.rating)}">${r.rating}/5</td>
        <td class="text-truncate" style="max-width:200px">${escapeHtml(detail)}</td>
        <td class="small text-body-secondary">${escapeHtml(extra)}</td>
        <td><span class="badge rounded-pill ${r.isReplied ? "text-bg-success-subtle text-success-emphasis" : "text-bg-warning-subtle text-warning-emphasis"}">${r.isReplied ? "Replied" : "Pending Reply"}</span></td>
        <td>
          <button class="btn btn-sm btn-link text-decoration-none rms-toggle-reply" ${!canReply ? "disabled" : ""} title="${!r.isReplied && !r.isEligibleForResponse ? "This review is not eligible for a response" : ""}">
            <i class="bi bi-chat-dots me-1"></i>${r.isReplied ? "View" : "Reply"} <i class="bi bi-chevron-down small"></i>
          </button>
        </td>
      </tr>
      <tr class="rms-ota-detail-row d-none" data-detail-for="${r.id}">
        <td colspan="7" class="bg-body-tertiary">
          <p class="small mb-2">${escapeHtml(r.reviewText || "")}</p>
          <div class="rms-ota-detail-body"></div>
        </td>
      </tr>`;
  }

  function detailBodyHtml(r) {
    if (r.isReplied) {
      return `<div class="alert alert-success py-2 small mb-1">${escapeHtml(r.replyText || "")}</div>${cfg.repliedNote ? `<p class="text-body-secondary small mb-0">${cfg.repliedNote}</p>` : ""}`;
    }
    return `
      <div class="d-flex flex-column gap-2">
        ${cfg.hasAiGenerate ? `<button class="btn btn-sm btn-outline-primary align-self-start rms-ota-generate" data-id="${r.id}"><i class="bi bi-stars me-1"></i><span class="rms-ota-generate-label">Generate AI Reply</span></button>` : ""}
        <div class="d-flex gap-2">
          <textarea class="form-control form-control-sm rms-ota-reply-text" rows="2" placeholder="Write a reply${cfg.hasAiGenerate ? ", or click Generate AI Reply…" : "…"}">${escapeHtml(r.replyText || "")}</textarea>
          <button class="btn btn-primary btn-sm rms-ota-send" data-id="${r.id}"><i class="bi bi-send"></i></button>
        </div>
      </div>`;
  }

  async function load() {
    const tbody = document.getElementById("ota-tbody");
    tbody.innerHTML = `<tr><td colspan="7" class="text-center text-body-secondary py-5">Loading…</td></tr>`;
    document.getElementById("ota-disabled-state").classList.add("d-none");
    document.getElementById("ota-main-content").classList.remove("d-none");

    try {
      const res = await api.getReviews({ page: state.page, limit: 20, search: state.search || undefined, replyStatus: state.replyStatus !== "all" ? state.replyStatus : undefined });
      const { reviews = [], total = 0, totalPages = 1 } = res.data.data;
      reviews.forEach(r => reviewsById.set(r.id, r));
      document.getElementById("ota-count").textContent = `${total} review${total !== 1 ? "s" : ""}`;

      tbody.innerHTML = reviews.length
        ? reviews.map(rowHtml).join("")
        : `<tr><td colspan="7" class="text-center text-body-secondary py-5">No reviews found</td></tr>`;
      wireRowEvents();
      renderPagination(totalPages);
    } catch (err) {
      if (err.response && err.response.data && err.response.data.channelDisabled) {
        document.getElementById("ota-main-content").classList.add("d-none");
        document.getElementById("ota-disabled-state").classList.remove("d-none");
        return;
      }
      tbody.innerHTML = `<tr><td colspan="7" class="text-center text-danger py-5">Failed to load reviews</td></tr>`;
    }
  }

  function wireRowEvents() {
    document.querySelectorAll(".rms-toggle-reply").forEach(btn => btn.addEventListener("click", () => {
      const id = btn.closest(".rms-ota-row").getAttribute("data-id");
      const detailRow = document.querySelector(`[data-detail-for="${id}"]`);
      const isOpen = openReplyId === id;
      document.querySelectorAll(".rms-ota-detail-row").forEach(r => r.classList.add("d-none"));
      openReplyId = isOpen ? null : id;
      if (!isOpen) {
        detailRow.classList.remove("d-none");
        detailRow.querySelector(".rms-ota-detail-body").innerHTML = detailBodyHtml(reviewsById.get(id));
        wireDetailEvents(id);
      }
    }));
  }

  function wireDetailEvents(id) {
    const genBtn = document.querySelector(`.rms-ota-generate[data-id="${id}"]`);
    if (genBtn) genBtn.addEventListener("click", () => generateAi(id));
    const sendBtn = document.querySelector(`.rms-ota-send[data-id="${id}"]`);
    if (sendBtn) sendBtn.addEventListener("click", () => sendReply(id));
  }

  async function generateAi(id) {
    if (generating) return;
    generating = true;
    const review = reviewsById.get(id);
    const btn = document.querySelector(`.rms-ota-generate[data-id="${id}"]`);
    const label = btn.querySelector(".rms-ota-generate-label");
    btn.disabled = true;
    label.textContent = "Generating…";
    try {
      const res = await RMS.api.aiApi.generateReply({ reviewText: review.reviewText, rating: review.rating, reviewerName: review.guestName, tone: "professional", reviewId: review.id, channel: cfg.aiChannel });
      const textarea = document.querySelector(`[data-detail-for="${id}"] .rms-ota-reply-text`);
      if (textarea) textarea.value = res.data.data.reply;
      RMS.ui.toast.success("AI reply generated");
    } catch {
      RMS.ui.toast.error("AI generation failed");
    } finally {
      generating = false;
      btn.disabled = false;
      label.textContent = "Generate AI Reply";
    }
  }

  async function sendReply(id) {
    const textarea = document.querySelector(`[data-detail-for="${id}"] .rms-ota-reply-text`);
    const text = textarea.value.trim();
    if (!text) return;
    const btn = document.querySelector(`.rms-ota-send[data-id="${id}"]`);
    btn.disabled = true;
    try {
      const res = await api.reply(id, text);
      RMS.ui.toast.success((res.data && res.data.message) || "Reply saved");
      openReplyId = null;
      load();
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to save reply");
      btn.disabled = false;
    }
  }

  function renderPagination(totalPages) {
    const wrap = document.getElementById("ota-pagination-wrap");
    if (totalPages <= 1) { wrap.classList.add("d-none"); return; }
    wrap.classList.remove("d-none");
    document.getElementById("ota-page-info").textContent = `Page ${state.page} of ${totalPages}`;
    document.getElementById("ota-page-prev").disabled = state.page === 1;
    document.getElementById("ota-page-next").disabled = state.page === totalPages;
    document.getElementById("ota-page-prev").onclick = () => { state.page = Math.max(1, state.page - 1); load(); };
    document.getElementById("ota-page-next").onclick = () => { state.page = Math.min(totalPages, state.page + 1); load(); };
  }

  async function doSync() {
    const btn = document.getElementById("ota-sync-btn");
    const icon = btn.querySelector("i");
    btn.disabled = true;
    icon.classList.add("rms-spin");
    try {
      const res = await api.sync();
      RMS.ui.toast.info((res.data && res.data.message) || "Sync queued");
      load();
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to queue sync");
    } finally {
      btn.disabled = false;
      icon.classList.remove("rms-spin");
    }
  }

  document.getElementById("ota-title").textContent = cfg.title;
  document.getElementById("ota-banner").innerHTML = cfg.banner;
  document.getElementById("ota-sync-btn").addEventListener("click", doSync);
  document.getElementById("ota-refresh-btn").addEventListener("click", load);
  document.getElementById("ota-search").addEventListener("input", RMS.format.debounce((e) => { state.search = e.target.value; state.page = 1; load(); }, 350));
  document.getElementById("ota-reply-status").addEventListener("change", (e) => { state.replyStatus = e.target.value; state.page = 1; load(); });

  load();
})();
