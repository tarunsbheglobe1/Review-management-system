(function () {
  const { escapeHtml } = RMS.format;
  const { bookingComApi, aiApi } = RMS.api;
  const MAX_LEN = 4000;
  const CATEGORY_SCORES = [
    { key: "cleanScore", label: "Clean" }, { key: "facilitiesScore", label: "Facilities" },
    { key: "locationScore", label: "Location" }, { key: "servicesScore", label: "Services" },
    { key: "staffScore", label: "Staff" }, { key: "valueScore", label: "Value" },
  ];

  const id = new URLSearchParams(location.search).get("id");
  let review = null;

  function scoreToFiveScale(score) { return Math.min(5, Math.max(1, Math.ceil(score / 2))); }

  function formatJson(raw) {
    try { return JSON.stringify(JSON.parse(raw), null, 2); } catch { return raw; }
  }

  async function load() {
    document.getElementById("bkd-loading").classList.remove("d-none");
    document.getElementById("bkd-content").classList.add("d-none");
    try {
      const res = await bookingComApi.getReview(id);
      review = res.data.data;
      render();
    } catch {
      RMS.ui.toast.error("Failed to load review");
    } finally {
      document.getElementById("bkd-loading").classList.add("d-none");
      document.getElementById("bkd-content").classList.remove("d-none");
    }
  }

  function render() {
    document.getElementById("bkd-guest-name").innerHTML = escapeHtml(review.guestName) + (review.isGenius ? ' <span class="badge text-bg-primary-subtle text-primary-emphasis" style="font-size:.6rem"><i class="bi bi-patch-check"></i> Genius</span>' : "");
    document.getElementById("bkd-date").textContent = new Date(review.createdTimestamp).toLocaleString();
    document.getElementById("bkd-score").textContent = `${review.overallScore}/10`;
    document.getElementById("bkd-headline").textContent = review.headline || "";
    document.getElementById("bkd-headline").classList.toggle("d-none", !review.headline);

    document.getElementById("bkd-fields").innerHTML = [
      ["Review ID", review.reviewId], ["Reservation ID", review.reservationId || "-"],
      ["Country", review.countryCode || "-"], ["Language", review.languageCode || "-"],
      ["Last Changed", new Date(review.lastChangedTimestamp).toLocaleString()], ["Hotel ID", review.hotelId],
    ].map(([label, value]) => `<div class="col-sm-6"><div class="text-body-secondary" style="font-size:.7rem">${label}</div><div class="fw-medium">${escapeHtml(String(value))}</div></div>`).join("");

    const hasCategoryScores = CATEGORY_SCORES.some(c => review[c.key] != null);
    document.getElementById("bkd-category-scores").classList.toggle("d-none", !hasCategoryScores);
    if (hasCategoryScores) {
      document.getElementById("bkd-category-scores").innerHTML = CATEGORY_SCORES.map(c => `
        <div class="col-4 col-sm-2"><div class="bg-body-tertiary rounded-3 p-2 text-center">
          <div class="text-uppercase text-body-secondary" style="font-size:.6rem">${c.label}</div>
          <div class="fw-semibold small">${review[c.key] ?? "-"}</div>
        </div></div>`).join("");
    }

    document.getElementById("bkd-positive").textContent = review.positiveReview || "—";
    document.getElementById("bkd-negative").textContent = review.negativeReview || "—";

    const badge = document.getElementById("bkd-reply-badge");
    badge.textContent = review.isReplied ? "Replied" : "Not replied";
    badge.className = "badge rounded-pill " + (review.isReplied ? "text-bg-success-subtle text-success-emphasis" : "text-bg-warning-subtle text-warning-emphasis");
    document.getElementById("bkd-reply-timestamp").textContent = review.replyTimestamp
      ? `Submitted ${new Date(review.replyTimestamp).toLocaleString()} — Booking.com moderates replies before they appear publicly.` : "";

    const isScoreOnly = !(review.positiveReview || "").trim() && !(review.negativeReview || "").trim();
    document.getElementById("bkd-scoreonly-warning").classList.toggle("d-none", !isScoreOnly);
    document.getElementById("bkd-reply-form").classList.toggle("d-none", isScoreOnly);

    const textarea = document.getElementById("bkd-reply-text");
    textarea.value = review.replyText || "";
    textarea.disabled = review.isReplied;
    updateReplyMeta();

    document.getElementById("bkd-send-label").textContent = review.isReplied ? "Already posted to Booking.com" : "Send Reply";
    document.getElementById("bkd-send").disabled = review.isReplied;
    document.getElementById("bkd-generate").disabled = review.isReplied;

    const logs = review.logs || [];
    document.getElementById("bkd-logs").innerHTML = logs.length ? logs.map(log => `
      <details class="border rounded-3 p-2 mb-2">
        <summary class="d-flex align-items-center justify-content-between small" style="cursor:pointer">
          <span class="fw-medium"><i class="bi ${log.success ? "bi-check2 text-success" : "bi-exclamation-triangle text-danger"} me-1"></i>${escapeHtml(log.event)}</span>
          <span class="text-body-secondary">${new Date(log.createdAt).toLocaleString()}</span>
        </summary>
        <div class="mt-2 small text-body-secondary">
          ${log.message ? `<p>${escapeHtml(log.message)}</p>` : ""}
          ${log.responsePayload ? `<div><p class="fw-medium mb-1"><i class="bi bi-filetype-json me-1"></i>API Response</p><pre class="bg-body-tertiary rounded p-2" style="overflow-x:auto">${escapeHtml(formatJson(log.responsePayload))}</pre></div>` : ""}
          ${log.requestPayload ? `<div><p class="fw-medium mb-1">Request</p><pre class="bg-body-tertiary rounded p-2" style="overflow-x:auto">${escapeHtml(formatJson(log.requestPayload))}</pre></div>` : ""}
        </div>
      </details>`).join("") : `<p class="text-body-secondary small">No events recorded yet.</p>`;

    if (review.rawApiResponse) {
      document.getElementById("bkd-raw-card").classList.remove("d-none");
      document.getElementById("bkd-raw").textContent = formatJson(review.rawApiResponse);
    }
  }

  function updateReplyMeta() {
    const trimmed = document.getElementById("bkd-reply-text").value.trim();
    const isTooLong = trimmed.length > MAX_LEN;
    document.getElementById("bkd-char-count").textContent = `${trimmed.length} / ${MAX_LEN}`;
    document.getElementById("bkd-char-count").classList.toggle("text-danger", isTooLong);
    const isDuplicate = !!review.replyText && review.replyText.trim() === trimmed && !review.isReplied;
    document.getElementById("bkd-duplicate-warning").classList.toggle("d-none", !isDuplicate);
  }
  document.getElementById("bkd-reply-text").addEventListener("input", updateReplyMeta);

  document.getElementById("bkd-generate").addEventListener("click", async () => {
    const btn = document.getElementById("bkd-generate");
    const label = document.getElementById("bkd-generate-label");
    btn.disabled = true; label.textContent = "Generating…";
    try {
      const reviewText = [review.headline, review.positiveReview, review.negativeReview].filter(Boolean).join("\n\n");
      const res = await aiApi.generateReply({ reviewText, rating: scoreToFiveScale(review.overallScore), reviewerName: review.guestName, tone: "professional", reviewId: id, channel: "booking" });
      document.getElementById("bkd-reply-text").value = res.data.data.reply;
      updateReplyMeta();
      const src = res.data.data.source === "nvidia_nim" ? "NVIDIA NIM" : res.data.data.source === "openai" ? "OpenAI" : "template";
      RMS.ui.toast.success(`AI reply generated via ${src}`);
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "AI generation failed — check AI settings");
    } finally {
      btn.disabled = false; label.textContent = "Generate AI Reply";
    }
  });

  document.getElementById("bkd-send").addEventListener("click", async () => {
    const text = document.getElementById("bkd-reply-text").value.trim();
    if (!text) return;
    const btn = document.getElementById("bkd-send");
    btn.disabled = true;
    try {
      const res = await bookingComApi.reply(id, text);
      if (res.data.success) RMS.ui.toast.success(res.data.message || "Reply posted to Booking.com");
      else RMS.ui.toast.error(res.data.message || "Booking.com rejected the reply");
      load();
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to save reply");
      btn.disabled = false;
    }
  });

  document.getElementById("bkd-refresh").addEventListener("click", async () => {
    const btn = document.getElementById("bkd-refresh");
    btn.disabled = true;
    try {
      const res = await bookingComApi.refreshReview(id);
      RMS.ui.toast.success(res.data.message || "Refreshed from Booking.com");
      load();
    } catch (err) {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to refresh from Booking.com");
    } finally {
      btn.disabled = false;
    }
  });

  load();
})();
