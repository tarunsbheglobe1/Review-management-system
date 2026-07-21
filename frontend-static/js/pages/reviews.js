(function () {
  const { formatRelativeTime, escapeHtml, getInitials, starRatingHtml, sentimentBadgeHtml, debounce, truncateText } = RMS.format;
  const { reviewsApi, aiApi, googleApi } = RMS.api;

  const TONES = ["professional", "friendly", "formal", "luxury", "hospitality", "empathetic"];

  const state = {
    search: "", rating: "all", sentiment: "all", hasReply: "", sortBy: "publishedAt", sortOrder: "desc", page: 1,
  };
  let reviewsById = new Map();
  let selected = null;
  let modalTone = "professional";
  let aiPrefilled = false;

  const revModal = new bootstrap.Modal(document.getElementById("rev-modal"));

  // Pre-fill search from ?search= (set by the global navbar search box)
  const urlSearch = new URLSearchParams(location.search).get("search");
  if (urlSearch) { state.search = urlSearch; document.getElementById("rev-search").value = urlSearch; }

  function reviewCardHtml(review) {
    const statusHtml = review.reply
      ? `<span class="badge rounded-pill text-bg-success-subtle text-success-emphasis"><i class="bi bi-check2"></i> Replied</span>`
      : (review.aiReplies && review.aiReplies[0])
        ? `<span class="badge rounded-pill text-bg-primary-subtle text-primary-emphasis"><i class="bi bi-stars"></i> AI draft ready</span>`
        : `<span class="badge rounded-pill text-bg-warning-subtle text-warning-emphasis"><i class="bi bi-chat"></i> Needs reply</span>`;
    return `
      <div class="col-sm-6 col-lg-4">
        <div class="card h-100 card-hover rms-review-card" style="cursor:pointer" data-id="${review.id}">
          <div class="card-body d-flex flex-column">
            <div class="d-flex align-items-start gap-2 mb-2">
              <div class="avatar-circle">${getInitials(review.reviewerName)}</div>
              <div class="flex-grow-1 min-w-0">
                <div class="fw-medium small text-truncate">${escapeHtml(review.reviewerName)}</div>
                <div class="text-body-secondary" style="font-size:.7rem">${formatRelativeTime(review.publishedAt)}</div>
              </div>
              ${sentimentBadgeHtml(review.sentiment, true)}
            </div>
            ${starRatingHtml(review.rating, 13)}
            <p class="text-body-secondary small mt-2 mb-2 flex-grow-1">${review.text ? escapeHtml(truncateText(review.text, 140)) : '<span class="fst-italic">No review text</span>'}</p>
            <div class="d-flex align-items-center gap-2 pt-2 border-top">
              ${statusHtml}
              ${review.googleReviewUrl ? `<a href="${review.googleReviewUrl}" target="_blank" rel="noopener" class="ms-auto text-body-secondary" onclick="event.stopPropagation()"><i class="bi bi-box-arrow-up-right"></i></a>` : ""}
            </div>
          </div>
        </div>
      </div>`;
  }

  async function load() {
    const grid = document.getElementById("rev-grid");
    grid.innerHTML = Array.from({ length: 6 }).map(() => `<div class="col-sm-6 col-lg-4"><div class="rms-skeleton" style="height:210px"></div></div>`).join("");

    try {
      const res = await reviewsApi.getAll({
        page: state.page, limit: 12,
        search: state.search || undefined,
        rating: state.rating !== "all" ? state.rating : undefined,
        sentiment: state.sentiment !== "all" ? state.sentiment : undefined,
        hasReply: state.hasReply !== "" ? state.hasReply : undefined,
        sortBy: state.sortBy, sortOrder: state.sortOrder,
      });
      const { reviews = [], total = 0, totalPages = 1 } = res.data.data;
      reviews.forEach(r => reviewsById.set(r.id, r));

      document.getElementById("rev-subtitle").textContent = total > 0 ? `${total} review${total !== 1 ? "s" : ""} in database` : "No reviews yet — sync from Google to get started";
      document.getElementById("rev-export").disabled = total === 0;

      if (reviews.length === 0) {
        const noFilters = state.rating === "all" && state.sentiment === "all" && !state.search;
        grid.innerHTML = `
          <div class="col-12 text-center py-5">
            <i class="bi ${noFilters ? "bi-wifi-off" : "bi-search"} fs-1 text-body-secondary opacity-50 d-block mb-3"></i>
            <p class="fw-semibold mb-1">${noFilters ? "No reviews in database" : "No reviews match your filters"}</p>
            <p class="text-body-secondary small">${noFilters ? "Configure your Google API credentials in Settings, then sync your reviews." : "Try adjusting your search or filter criteria"}</p>
            ${noFilters ? `<a href="/settings.html" class="btn btn-outline-secondary btn-sm me-2">Settings</a><button class="btn btn-primary btn-sm" id="rev-empty-sync">Sync Now</button>`
              : `<button class="btn btn-outline-secondary btn-sm" id="rev-clear-filters">Clear all filters</button>`}
          </div>`;
        const syncBtn = document.getElementById("rev-empty-sync");
        if (syncBtn) syncBtn.addEventListener("click", doSync);
        const clearBtn = document.getElementById("rev-clear-filters");
        if (clearBtn) clearBtn.addEventListener("click", () => {
          state.search = ""; state.rating = "all"; state.sentiment = "all"; state.hasReply = ""; state.page = 1;
          document.getElementById("rev-search").value = "";
          document.getElementById("rev-filter-rating").value = "all";
          document.getElementById("rev-filter-sentiment").value = "all";
          document.getElementById("rev-filter-hasreply").value = "";
          load();
        });
      } else {
        grid.innerHTML = reviews.map(reviewCardHtml).join("");
        grid.querySelectorAll(".rms-review-card").forEach(el => el.addEventListener("click", () => openReview(reviewsById.get(el.getAttribute("data-id")))));
      }

      renderPagination(total, totalPages);
    } catch {
      grid.innerHTML = `<div class="col-12 text-center py-5 text-danger">Failed to load reviews</div>`;
    }
  }

  function renderPagination(total, totalPages) {
    const wrap = document.getElementById("rev-pagination-wrap");
    if (totalPages <= 1) { wrap.classList.add("d-none"); return; }
    wrap.classList.remove("d-none");
    document.getElementById("rev-pagination-info").textContent = `Page ${state.page} of ${totalPages} · ${total} reviews`;
    const btns = document.getElementById("rev-pagination-buttons");
    let pages = [];
    if (totalPages <= 5) pages = Array.from({ length: totalPages }, (_, i) => i + 1);
    else if (state.page <= 3) pages = [1, 2, 3, 4, 5];
    else if (state.page >= totalPages - 2) pages = Array.from({ length: 5 }, (_, i) => totalPages - 4 + i);
    else pages = Array.from({ length: 5 }, (_, i) => state.page - 2 + i);

    btns.innerHTML = `
      <button class="btn btn-outline-secondary" id="rev-page-prev" ${state.page === 1 ? "disabled" : ""}><i class="bi bi-chevron-left"></i></button>
      ${pages.map(p => `<button class="btn ${p === state.page ? "btn-primary" : "btn-outline-secondary"} rev-page-btn" data-page="${p}">${p}</button>`).join("")}
      <button class="btn btn-outline-secondary" id="rev-page-next" ${state.page === totalPages ? "disabled" : ""}><i class="bi bi-chevron-right"></i></button>`;
    document.getElementById("rev-page-prev").addEventListener("click", () => { state.page = Math.max(1, state.page - 1); load(); });
    document.getElementById("rev-page-next").addEventListener("click", () => { state.page = Math.min(totalPages, state.page + 1); load(); });
    btns.querySelectorAll(".rev-page-btn").forEach(el => el.addEventListener("click", () => { state.page = +el.getAttribute("data-page"); load(); }));
  }

  function openReview(review) {
    if (!review) return;
    selected = review;
    modalTone = "professional";
    document.getElementById("rev-modal-avatar").textContent = getInitials(review.reviewerName);
    document.getElementById("rev-modal-name").textContent = review.reviewerName;
    document.getElementById("rev-modal-meta").innerHTML = `${starRatingHtml(review.rating, 12)} ${sentimentBadgeHtml(review.sentiment, true)} <span class="text-body-secondary">${formatRelativeTime(review.publishedAt)}</span>`;
    document.getElementById("rev-modal-text").textContent = review.text || "No review text.";
    const existingBox = document.getElementById("rev-modal-existing-reply");
    if (review.reply) { existingBox.classList.remove("d-none"); existingBox.innerHTML = `<i class="bi bi-check2 me-1"></i><strong>Your Reply:</strong> ${escapeHtml(review.reply.text)}`; }
    else existingBox.classList.add("d-none");

    if (review.reply && review.reply.text) { document.getElementById("rev-modal-textarea").value = review.reply.text; aiPrefilled = false; }
    else {
      const suggestion = review.aiReplies && review.aiReplies[0] ? review.aiReplies[0].generatedReply : "";
      document.getElementById("rev-modal-textarea").value = suggestion;
      aiPrefilled = !!suggestion;
    }
    updateAiBanner();
    renderTones();
    revModal.show();
  }

  function updateAiBanner() {
    document.getElementById("rev-modal-ai-banner").classList.toggle("d-none", !aiPrefilled);
  }
  document.getElementById("rev-modal-ai-banner-dismiss").addEventListener("click", () => { aiPrefilled = false; updateAiBanner(); });
  document.getElementById("rev-modal-textarea").addEventListener("input", () => { if (aiPrefilled) { aiPrefilled = false; updateAiBanner(); } });

  function renderTones() {
    document.getElementById("rev-modal-tones").innerHTML = TONES.map(t => `
      <button type="button" class="btn btn-sm ${t === modalTone ? "btn-primary" : "btn-outline-secondary"} rev-tone-btn" data-tone="${t}">${t.charAt(0).toUpperCase() + t.slice(1)}</button>`).join("");
    document.querySelectorAll(".rev-tone-btn").forEach(el => el.addEventListener("click", () => { modalTone = el.getAttribute("data-tone"); renderTones(); }));
  }

  document.getElementById("rev-modal-generate").addEventListener("click", async () => {
    if (!selected) return;
    const btn = document.getElementById("rev-modal-generate");
    const label = document.getElementById("rev-modal-generate-label");
    btn.disabled = true;
    label.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>Generating AI Reply…`;
    try {
      const res = await aiApi.generateReply({ reviewText: selected.text, rating: selected.rating, reviewerName: selected.reviewerName, tone: modalTone, reviewId: selected.id });
      document.getElementById("rev-modal-textarea").value = res.data.data.reply;
      aiPrefilled = false; updateAiBanner();
      const src = res.data.data.source === "nvidia_nim" ? "NVIDIA NIM" : res.data.data.source === "openai" ? "OpenAI" : "template";
      RMS.ui.toast.success(`AI reply generated via ${src}`);
    } catch {
      RMS.ui.toast.error("AI generation failed");
    } finally {
      btn.disabled = false;
      label.textContent = document.getElementById("rev-modal-textarea").value ? "Regenerate AI Reply" : "Generate AI Reply";
    }
  });

  document.getElementById("rev-modal-save").addEventListener("click", async () => {
    const text = document.getElementById("rev-modal-textarea").value.trim();
    if (!text || !selected) return;
    const btn = document.getElementById("rev-modal-save");
    btn.disabled = true;
    try {
      const res = await reviewsApi.reply(selected.id, text);
      const { postedToGoogle, isPlacesReview } = res.data.data || {};
      if (postedToGoogle) RMS.ui.toast.success("Reply posted to Google!");
      else if (isPlacesReview) RMS.ui.toast.success("Reply saved", "This review came from Google Places API. To reply publicly on Google, visit the review on Google Maps.");
      else RMS.ui.toast.success("Reply saved", "To enable Google posting, claim your business at business.google.com.");
      revModal.hide();
      load();
    } catch {
      RMS.ui.toast.error("Failed to save reply");
    } finally {
      btn.disabled = false;
    }
  });

  async function doSync() {
    const label = document.getElementById("rev-sync-label");
    const icon = document.querySelector("#rev-sync i");
    document.getElementById("rev-sync").disabled = true;
    icon.classList.add("rms-spin");
    label.textContent = "Syncing…";
    try {
      const res = await googleApi.syncReviews();
      const count = (res.data.data && res.data.data.newReviews) || 0;
      RMS.ui.toast.success(`Sync complete! ${count} new review${count !== 1 ? "s" : ""} fetched.`);
      load();
    } catch {
      RMS.ui.toast.error("Sync failed — check your Google credentials in Settings");
    } finally {
      document.getElementById("rev-sync").disabled = false;
      icon.classList.remove("rms-spin");
      label.textContent = "Sync Reviews";
    }
  }
  document.getElementById("rev-sync").addEventListener("click", doSync);

  document.getElementById("rev-export").addEventListener("click", async () => {
    try {
      const res = await reviewsApi.export("csv");
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url; a.download = `reviews-${Date.now()}.csv`; a.click();
      URL.revokeObjectURL(url);
      RMS.ui.toast.success("Reviews exported");
    } catch {
      RMS.ui.toast.error("Export failed");
    }
  });

  const debouncedSearchLoad = debounce(() => { state.page = 1; load(); }, 350);
  document.getElementById("rev-search").addEventListener("input", (e) => { state.search = e.target.value; debouncedSearchLoad(); });

  document.getElementById("rev-toggle-filters").addEventListener("click", () => document.getElementById("rev-filters-panel").classList.toggle("d-none"));
  document.getElementById("rev-filter-rating").addEventListener("change", (e) => { state.rating = e.target.value; state.page = 1; load(); });
  document.getElementById("rev-filter-sentiment").addEventListener("change", (e) => { state.sentiment = e.target.value; state.page = 1; load(); });
  document.getElementById("rev-filter-hasreply").addEventListener("change", (e) => { state.hasReply = e.target.value; state.page = 1; load(); });
  document.getElementById("rev-filter-sortby").addEventListener("change", (e) => { state.sortBy = e.target.value; load(); });
  document.getElementById("rev-filter-sortorder").addEventListener("click", (e) => {
    state.sortOrder = state.sortOrder === "desc" ? "asc" : "desc";
    e.target.textContent = state.sortOrder === "desc" ? "↓" : "↑";
    load();
  });

  load();
})();
