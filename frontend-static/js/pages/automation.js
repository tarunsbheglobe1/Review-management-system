(function () {
  const { escapeHtml, formatRelativeTime, getInitials, starRatingHtml, sentimentBadgeHtml, truncateText } = RMS.format;
  const { reviewsApi, bookingComApi, expediaApi, aiApi, automationApi, settingsApi } = RMS.api;

  const CHANNEL_LABEL = { google: "Google", booking: "Booking.com", expedia: "Expedia" };
  function postReplyFor(channel, id, text) {
    if (channel === "booking") return bookingComApi.reply(id, text);
    if (channel === "expedia") return expediaApi.reply(id, text);
    return reviewsApi.reply(id, text);
  }

  let allReviews = [];
  const rejectedIds = new Set();
  const localDrafts = new Map();
  let ratingFilter = "all";
  let editingReview = null;

  const editModal = new bootstrap.Modal(document.getElementById("auto-edit-modal"));

  function statCardHtml(icon, color, bg, label, value) {
    return `<div class="col-6 col-lg-3"><div class="card h-100"><div class="card-body">
      <div class="rms-stat-icon ${bg} mb-2"><i class="bi ${icon} ${color}"></i></div>
      <div class="fs-4 fw-bold">${value}</div><div class="small text-body-secondary">${label}</div>
    </div></div></div>`;
  }

  function renderStats() {
    const queue = getQueue();
    document.getElementById("auto-stat-cards").innerHTML = [
      statCardHtml("bi-clock", "text-warning", "bg-warning-subtle", "Pending Approval", queue.length),
      statCardHtml("bi-stars", "text-purple", "bg-primary-subtle", "Total AI Drafts", allReviews.length),
      statCardHtml("bi-x-circle", "text-danger", "bg-danger-subtle", "Rejected", rejectedIds.size),
      statCardHtml("bi-lightning", "text-success", "bg-success-subtle", "AI + Auto", "Active"),
    ].join("");
  }

  function getQueue() {
    return allReviews.filter(r => !rejectedIds.has(r.id) && (ratingFilter === "all" || r.rating === +ratingFilter));
  }

  function cardHtml(review) {
    const aiReply = review.aiReplies[0];
    const displayText = localDrafts.has(review.id) ? localDrafts.get(review.id) : aiReply.generatedReply;
    return `
      <div class="col-md-6">
        <div class="card h-100 rms-auto-card" data-id="${review.id}">
          <div class="card-body border-bottom pb-3">
            <div class="d-flex align-items-start gap-2">
              <div class="avatar-circle">${getInitials(review.reviewerName)}</div>
              <div class="flex-grow-1 min-w-0">
                <div class="d-flex align-items-center gap-2 flex-wrap">
                  <span class="fw-semibold small">${escapeHtml(review.reviewerName)}</span>
                  <span class="badge text-bg-secondary" style="font-size:.65rem">${CHANNEL_LABEL[review.channel] || review.channel}</span>
                  ${starRatingHtml(review.rating, 12)}
                  ${sentimentBadgeHtml(review.sentiment, true)}
                  <span class="text-body-secondary small ms-auto">${formatRelativeTime(review.publishedAt)}</span>
                </div>
                <p class="text-body-secondary small mt-1 mb-0">${review.text ? escapeHtml(truncateText(review.text, 140)) : '<span class="fst-italic">No review text</span>'}</p>
              </div>
            </div>
          </div>
          <div class="card-body pt-3">
            <div class="d-flex align-items-center gap-2 mb-2">
              <i class="bi bi-stars text-purple"></i><span class="small fw-semibold text-purple">AI Generated Reply</span>
              <span class="text-body-secondary ms-auto small"><i class="bi bi-clock me-1"></i>${formatRelativeTime(aiReply.createdAt)}</span>
            </div>
            <div class="alert alert-primary py-2 small rms-auto-reply-text">${escapeHtml(displayText)}</div>
            <div class="d-flex flex-wrap gap-2">
              <button class="btn btn-success btn-sm flex-grow-1 rms-auto-approve"><i class="bi bi-check2-circle me-1"></i>Approve &amp; Post</button>
              <button class="btn btn-outline-primary btn-sm rms-auto-regenerate"><i class="bi bi-arrow-repeat me-1"></i>Regenerate</button>
              <button class="btn btn-outline-secondary btn-sm rms-auto-edit"><i class="bi bi-pencil me-1"></i>Edit</button>
              <button class="btn btn-outline-danger btn-sm rms-auto-reject"><i class="bi bi-x-circle me-1"></i>Reject</button>
            </div>
          </div>
        </div>
      </div>`;
  }

  function render() {
    renderStats();
    const queue = getQueue();
    document.getElementById("auto-queue-count").classList.toggle("d-none", queue.length === 0);
    document.getElementById("auto-queue-count").textContent = `${queue.length} pending`;
    const container = document.getElementById("auto-queue");
    if (queue.length === 0) {
      container.innerHTML = `<div class="col-12 text-center py-5">
        <i class="bi bi-check-circle text-success fs-1 d-block mb-3"></i>
        <p class="fw-semibold mb-1">Queue is clear!</p>
        <p class="text-body-secondary small">${allReviews.length === 0 ? "No AI drafts yet. Enable Auto-Generate Replies in Settings → AI Configuration to start generating drafts automatically when reviews sync." : `All ${allReviews.length} AI draft${allReviews.length !== 1 ? "s" : ""} have been processed.`}</p>
        ${allReviews.length === 0 ? `<a href="/settings.html" class="btn btn-primary btn-sm">Go to Settings</a>` : ""}
      </div>`;
      return;
    }
    container.innerHTML = queue.map(cardHtml).join("");
    container.querySelectorAll(".rms-auto-card").forEach(card => {
      const id = card.getAttribute("data-id");
      const review = allReviews.find(r => r.id === id);
      card.querySelector(".rms-auto-approve").addEventListener("click", () => approve(review));
      card.querySelector(".rms-auto-regenerate").addEventListener("click", (e) => regenerate(review, e.target.closest("button")));
      card.querySelector(".rms-auto-edit").addEventListener("click", () => openEdit(review));
      card.querySelector(".rms-auto-reject").addEventListener("click", () => reject(review.id));
    });
  }

  async function loadQueue() {
    try {
      const res = await automationApi.getPendingAiReplies();
      allReviews = (res.data.data || []).map(item => ({
        id: item.id, channel: item.channel, reviewerName: item.reviewerName, rating: item.rating,
        text: item.text, sentiment: item.sentiment, publishedAt: item.publishedAt, aiReplies: [item.aiReply],
      }));
      render();
    } catch {
      RMS.ui.toast.error("Failed to load approval queue");
    }
  }

  async function approve(review) {
    const draft = localDrafts.has(review.id) ? localDrafts.get(review.id) : review.aiReplies[0].generatedReply;
    if (!draft) return;
    try {
      await postReplyFor(review.channel, review.id, draft);
      if (review.aiReplies[0].id) await aiApi.markUsed(review.aiReplies[0].id).catch(() => {});
      RMS.ui.toast.success(`Reply posted for ${review.reviewerName}`);
      rejectedIds.add(review.id);
      localDrafts.delete(review.id);
      render();
    } catch {
      RMS.ui.toast.error("Failed to post reply");
    }
  }

  async function regenerate(review, btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>Generating…`;
    try {
      const res = await aiApi.generateReply({ reviewText: review.text, rating: review.rating, reviewerName: review.reviewerName, tone: "professional", reviewId: review.id, channel: review.channel });
      localDrafts.set(review.id, res.data.data.reply);
      const src = res.data.data.source === "nvidia_nim" ? "NVIDIA NIM" : res.data.data.source === "openai" ? "OpenAI" : "template";
      RMS.ui.toast.success(`New AI reply generated via ${src}`);
      render();
    } catch {
      RMS.ui.toast.error("AI generation failed — check AI settings");
      btn.disabled = false;
      btn.innerHTML = `<i class="bi bi-arrow-repeat me-1"></i>Regenerate`;
    }
  }

  function reject(id) {
    rejectedIds.add(id);
    localDrafts.delete(id);
    RMS.ui.toast.info("Reply rejected — review moved back to manual queue");
    render();
  }

  function openEdit(review) {
    editingReview = review;
    document.getElementById("auto-edit-reviewer").textContent = `Replying to ${review.reviewerName}`;
    document.getElementById("auto-edit-review-text").textContent = truncateText(review.text || "No review text", 200);
    document.getElementById("auto-edit-textarea").value = localDrafts.has(review.id) ? localDrafts.get(review.id) : review.aiReplies[0].generatedReply;
    editModal.show();
  }

  document.getElementById("auto-edit-save").addEventListener("click", async () => {
    if (!editingReview) return;
    const text = document.getElementById("auto-edit-textarea").value.trim();
    if (!text) return;
    const btn = document.getElementById("auto-edit-save");
    btn.disabled = true;
    try {
      await postReplyFor(editingReview.channel, editingReview.id, text);
      RMS.ui.toast.success("Reply posted!");
      rejectedIds.add(editingReview.id);
      editModal.hide();
      render();
    } catch {
      RMS.ui.toast.error("Failed to post reply");
    } finally {
      btn.disabled = false;
    }
  });

  document.querySelectorAll("#auto-rating-filter button").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll("#auto-rating-filter button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    ratingFilter = btn.getAttribute("data-rating");
    render();
  }));

  document.getElementById("auto-refresh").addEventListener("click", loadQueue);

  // Rules panel
  async function loadRules() {
    try {
      const res = await settingsApi.get();
      const s = (res.data.data && res.data.data.automation) || {};
      document.getElementById("auto-post-5").checked = s.autoPostFiveStars === "true";
      document.getElementById("auto-post-4").checked = s.autoPostFourStars === "true";
      if (s.requireApprovalBelow) { const el = document.getElementById("ab-" + s.requireApprovalBelow); if (el) el.checked = true; }
      document.getElementById("auto-notify-negative").checked = s.notifyOnNegative !== "false";
      if (s.delayMinutes !== undefined) { const el = document.getElementById("dm-" + s.delayMinutes); if (el) el.checked = true; }
    } catch {}
  }
  document.getElementById("auto-save-rules").addEventListener("click", async () => {
    const btn = document.getElementById("auto-save-rules");
    btn.disabled = true;
    document.getElementById("auto-save-rules-label").innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>Saving…`;
    const approvalBelow = document.querySelector('input[name="approvalBelow"]:checked');
    const delay = document.querySelector('input[name="delayMinutes"]:checked');
    try {
      await settingsApi.update("automation", {
        autoPostFiveStars: String(document.getElementById("auto-post-5").checked),
        autoPostFourStars: String(document.getElementById("auto-post-4").checked),
        requireApprovalBelow: approvalBelow ? approvalBelow.value : "3",
        notifyOnNegative: String(document.getElementById("auto-notify-negative").checked),
        delayMinutes: delay ? delay.value : "0",
      });
      RMS.ui.toast.success("Automation rules saved");
    } catch {
      RMS.ui.toast.error("Failed to save rules");
    } finally {
      btn.disabled = false;
      document.getElementById("auto-save-rules-label").textContent = "Save Rules";
    }
  });

  loadRules();
  loadQueue();
})();
