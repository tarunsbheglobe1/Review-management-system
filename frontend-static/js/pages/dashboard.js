(function () {
  const { formatRelativeTime, escapeHtml, getInitials, starRatingHtml, sentimentBadgeHtml } = RMS.format;
  const { analyticsApi, reviewsApi, aiApi } = RMS.api;

  const RATING_COLORS = ["#22c55e", "#84cc16", "#eab308", "#f97316", "#ef4444"];
  const RANGES = { "7d": "Last 7 Days", "15d": "Last 15 Days", thisMonth: "This Month", lastMonth: "Last Month", thisYear: "This Year", lastYear: "Last Year", all: "All Time" };
  const TONES = ["professional", "friendly", "formal", "luxury", "empathetic"];

  let range = "7d";
  let trendChart, sentimentChart, ratingChart;
  let currentReview = null;
  let modalTone = "professional";

  const drillOffcanvas = new bootstrap.Offcanvas(document.getElementById("dash-drill-offcanvas"));
  const replyModal = new bootstrap.Modal(document.getElementById("dash-reply-modal"));

  function statCardHtml(card, idx) {
    return `
      <div class="col-6 col-lg-3">
        <div class="card h-100 shadow-sm card-hover" style="cursor:pointer" data-drill-idx="${idx}">
          <div class="card-body">
            <div class="d-flex align-items-start justify-content-between mb-3">
              <div class="rms-stat-icon ${card.iconBg}"><i class="bi ${card.icon} ${card.iconColor}"></i></div>
            </div>
            <div class="fs-3 fw-bold">${card.value}</div>
            <div class="small fw-medium text-body-secondary">${card.title}</div>
            <div class="text-body-secondary" style="font-size:.7rem">${card.description}</div>
          </div>
        </div>
      </div>`;
  }

  function reviewRowHtml(review) {
    const statusBadge = review.reply
      ? `<span class="badge rounded-pill text-bg-success-subtle text-success-emphasis" style="font-size:.65rem"><i class="bi bi-check2"></i> Replied</span>`
      : (review.aiReplies && review.aiReplies[0])
        ? `<span class="badge rounded-pill text-bg-primary-subtle text-primary-emphasis" style="font-size:.65rem"><i class="bi bi-stars"></i> AI draft</span>`
        : `<span class="badge rounded-pill text-bg-warning-subtle text-warning-emphasis" style="font-size:.65rem">Needs reply</span>`;
    return `
      <button class="btn btn-light w-100 text-start d-flex align-items-start gap-2 mb-1 rms-review-row" data-id="${review.id}">
        <div class="avatar-circle">${getInitials(review.reviewerName)}</div>
        <div class="flex-grow-1 min-w-0">
          <div class="d-flex align-items-center gap-2 flex-wrap">
            <span class="fw-medium small text-truncate">${escapeHtml(review.reviewerName)}</span>
            ${starRatingHtml(review.rating, 11)}
          </div>
          <div class="text-body-secondary small text-truncate">${escapeHtml(review.text || "No review text")}</div>
          <div class="d-flex align-items-center gap-2 mt-1">
            <span class="text-body-secondary" style="font-size:.65rem">${formatRelativeTime(review.publishedAt)}</span>
            ${statusBadge}
          </div>
        </div>
      </button>`;
  }

  let allReviewsById = new Map();
  let statConfigs = [];

  async function load() {
    const [summaryRes, trendsRes, ratingRes, recentRes] = await Promise.allSettled([
      analyticsApi.getSummary({ range }),
      analyticsApi.getTrends("1y"),
      analyticsApi.getRatingDistribution({ range }),
      reviewsApi.getAll({ limit: 5, sortBy: "publishedAt", sortOrder: "desc" }),
    ]);

    const summary = summaryRes.status === "fulfilled" ? summaryRes.value.data.data : null;
    const trends = trendsRes.status === "fulfilled" ? trendsRes.value.data.data : [];
    const ratingDist = ratingRes.status === "fulfilled" ? ratingRes.value.data.data : [];
    const recent = recentRes.status === "fulfilled" ? (recentRes.value.data.data.reviews || []) : [];

    recent.forEach(r => allReviewsById.set(r.id, r));

    const hasData = summary && (summary.totalReviewsAllTime || 0) > 0;
    document.getElementById("dash-live-badge").classList.toggle("d-none", !hasData);
    document.getElementById("dash-nodata-badge").classList.toggle("d-none", hasData);
    document.getElementById("dash-range").classList.toggle("d-none", !hasData);
    document.getElementById("dash-setup-banner").classList.toggle("d-none", !!hasData);
    document.getElementById("dash-charts-row").classList.toggle("d-none", !hasData);
    document.getElementById("dash-bottom-row").classList.toggle("d-none", !hasData);
    document.getElementById("dash-steps-row").classList.toggle("d-none", !!hasData);
    document.getElementById("dash-subtitle").textContent = hasData ? "Click any card, chart, or review to explore and reply" : "Connect Google Business Profile to see live data";

    const rangeLabel = RANGES[range];
    const unreplied = (summary && summary.unrepliedCount) || 0;
    statConfigs = [
      { title: "Reviews", value: (summary && summary.totalReviews) || 0, description: rangeLabel, icon: "bi-chat-dots", iconColor: "text-primary", iconBg: "bg-primary-subtle", filter: { label: "All Reviews", params: { sortBy: "publishedAt", sortOrder: "desc" } } },
      { title: "Average Rating", value: summary && summary.averageRating ? Number(summary.averageRating).toFixed(1) : "—", description: rangeLabel, icon: "bi-star", iconColor: "text-warning", iconBg: "bg-warning-subtle", filter: { label: "Top Rated Reviews", params: { sortBy: "rating", sortOrder: "desc" } } },
      { title: "Positive Reviews", value: (summary && summary.positiveCount) || 0, description: rangeLabel, icon: "bi-hand-thumbs-up", iconColor: "text-success", iconBg: "bg-success-subtle", filter: { label: "Positive Reviews", params: { sentiment: "positive" } } },
      { title: "Needs Reply", value: unreplied, description: rangeLabel, icon: "bi-exclamation-triangle", iconColor: "text-purple", iconBg: "bg-primary-subtle", filter: { label: "Reviews Awaiting Reply", params: { hasReply: "false" } } },
    ];
    document.getElementById("dash-stat-cards").innerHTML = statConfigs.map(statCardHtml).join("");
    document.querySelectorAll("[data-drill-idx]").forEach(el => el.addEventListener("click", () => openDrill(statConfigs[+el.getAttribute("data-drill-idx")].filter)));

    if (!hasData) return;

    // Trend chart
    const trendData = (trends || []).map(t => {
      let label = t.date;
      try { label = new Date(t.date + "-01").toLocaleDateString("en-US", { month: "short" }); } catch {}
      return { label, reviews: t.count, avgRating: t.averageRating };
    });
    if (trendChart) trendChart.destroy();
    const trendCtx = document.getElementById("dash-trend-chart").getContext("2d");
    const gradient = trendCtx.createLinearGradient(0, 0, 0, 200);
    gradient.addColorStop(0, "rgba(99,102,241,.25)");
    gradient.addColorStop(1, "rgba(99,102,241,0)");
    trendChart = new Chart(trendCtx, {
      type: "line",
      data: { labels: trendData.map(t => t.label), datasets: [{ label: "Reviews", data: trendData.map(t => t.reviews), borderColor: "#6366f1", backgroundColor: gradient, fill: true, tension: 0.3, pointRadius: 3 }] },
      options: {
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => [`Reviews: ${ctx.parsed.y}`, trendData[ctx.dataIndex].avgRating ? `Avg Rating: ${Number(trendData[ctx.dataIndex].avgRating).toFixed(1)}` : null].filter(Boolean) } } },
        scales: { y: { beginAtZero: true } },
      },
    });

    // Sentiment doughnut
    const sentimentData = [
      { name: "Positive", value: summary.positiveCount, fill: "#22c55e", key: "positive" },
      { name: "Neutral", value: summary.neutralCount, fill: "#94a3b8", key: "neutral" },
      { name: "Negative", value: summary.negativeCount, fill: "#ef4444", key: "negative" },
    ];
    if (sentimentChart) sentimentChart.destroy();
    sentimentChart = new Chart(document.getElementById("dash-sentiment-chart"), {
      type: "doughnut",
      data: { labels: sentimentData.map(s => s.name), datasets: [{ data: sentimentData.map(s => s.value), backgroundColor: sentimentData.map(s => s.fill), borderWidth: 0 }] },
      options: { cutout: "55%", plugins: { legend: { display: false } }, onClick: (evt, elements) => {
        if (elements.length) openDrill({ label: `${sentimentData[elements[0].index].name} Reviews`, params: { sentiment: sentimentData[elements[0].index].key } });
      } },
    });
    document.getElementById("dash-sentiment-legend").innerHTML = sentimentData.map(s => `
      <button class="btn btn-sm btn-link text-decoration-none p-0 rms-sentiment-legend-item small" data-key="${s.key}" data-name="${escapeHtml(s.name)}">
        <span class="d-inline-block rounded-circle me-1" style="width:8px;height:8px;background:${s.fill}"></span>${s.name}: <strong>${s.value}</strong>
      </button>`).join(" ");
    document.querySelectorAll(".rms-sentiment-legend-item").forEach(el => el.addEventListener("click", () => openDrill({ label: `${el.getAttribute("data-name")} Reviews`, params: { sentiment: el.getAttribute("data-key") } })));

    // Rating distribution bar
    const ratingChartData = (ratingDist || []).map(r => ({ rating: r.rating, count: r.count, fill: RATING_COLORS[5 - r.rating] || RATING_COLORS[4] }));
    if (ratingChart) ratingChart.destroy();
    ratingChart = new Chart(document.getElementById("dash-rating-chart"), {
      type: "bar",
      data: { labels: ratingChartData.map(r => r.rating + "★"), datasets: [{ data: ratingChartData.map(r => r.count), backgroundColor: ratingChartData.map(r => r.fill) }] },
      options: { indexAxis: "y", plugins: { legend: { display: false } }, onClick: (evt, elements) => {
        if (elements.length) openDrill({ label: `${ratingChartData[elements[0].index].rating}★ Reviews`, params: { rating: String(ratingChartData[elements[0].index].rating) } });
      } },
    });

    // Recent reviews
    const recentEl = document.getElementById("dash-recent-reviews");
    recentEl.innerHTML = recent.length ? recent.map(reviewRowHtml).join("") : `<p class="text-body-secondary small text-center py-4">No reviews yet</p>`;
    recentEl.querySelectorAll(".rms-review-row").forEach(el => el.addEventListener("click", () => openReplyModal(allReviewsById.get(el.getAttribute("data-id")))));
  }

  async function openDrill(filter) {
    document.getElementById("dash-drill-title").textContent = filter.label;
    document.getElementById("dash-drill-subtitle").textContent = "Loading…";
    document.getElementById("dash-drill-body").innerHTML = Array.from({ length: 5 }).map(() => `<div class="rms-skeleton mb-2" style="height:70px"></div>`).join("");
    drillOffcanvas.show();
    try {
      const res = await reviewsApi.getAll({ limit: 20, ...filter.params });
      const { reviews = [], total = 0 } = res.data.data;
      reviews.forEach(r => allReviewsById.set(r.id, r));
      document.getElementById("dash-drill-subtitle").textContent = `${total} review${total !== 1 ? "s" : ""} — click to reply`;
      const body = document.getElementById("dash-drill-body");
      body.innerHTML = reviews.length ? reviews.map(reviewRowHtml).join("") : `<p class="text-body-secondary small text-center py-5">No reviews match this filter</p>`;
      body.querySelectorAll(".rms-review-row").forEach(el => el.addEventListener("click", () => {
        drillOffcanvas.hide();
        setTimeout(() => openReplyModal(allReviewsById.get(el.getAttribute("data-id"))), 300);
      }));
    } catch {
      document.getElementById("dash-drill-body").innerHTML = `<p class="text-danger small text-center py-5">Failed to load reviews</p>`;
    }
  }

  function openReplyModal(review) {
    if (!review) return;
    currentReview = review;
    modalTone = "professional";
    document.getElementById("dash-modal-avatar").textContent = getInitials(review.reviewerName);
    document.getElementById("dash-modal-name").textContent = review.reviewerName;
    document.getElementById("dash-modal-meta").innerHTML = `${starRatingHtml(review.rating, 12)} ${sentimentBadgeHtml(review.sentiment, true)} <span class="text-body-secondary">${formatRelativeTime(review.publishedAt)}</span>`;
    document.getElementById("dash-modal-text").textContent = review.text || "No review text.";
    const existingBox = document.getElementById("dash-modal-existing-reply");
    if (review.reply) { existingBox.classList.remove("d-none"); existingBox.innerHTML = `<i class="bi bi-check2 me-1"></i><strong>Existing Reply:</strong> ${escapeHtml(review.reply.text)}`; }
    else existingBox.classList.add("d-none");
    document.getElementById("dash-modal-textarea").value = (review.reply && review.reply.text) || "";
    renderTones();
    replyModal.show();
  }

  function renderTones() {
    document.getElementById("dash-modal-tones").innerHTML = TONES.map(t => `
      <button type="button" class="btn btn-sm ${t === modalTone ? "btn-primary" : "btn-outline-secondary"} rms-tone-btn" data-tone="${t}">${t.charAt(0).toUpperCase() + t.slice(1)}</button>`).join("");
    document.querySelectorAll(".rms-tone-btn").forEach(el => el.addEventListener("click", () => { modalTone = el.getAttribute("data-tone"); renderTones(); }));
  }

  document.getElementById("dash-modal-generate").addEventListener("click", async () => {
    if (!currentReview) return;
    const btn = document.getElementById("dash-modal-generate");
    const label = document.getElementById("dash-modal-generate-label");
    btn.disabled = true;
    label.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>Generating…`;
    try {
      const res = await aiApi.generateReply({ reviewText: currentReview.text, rating: currentReview.rating, reviewerName: currentReview.reviewerName, tone: modalTone, reviewId: currentReview.id });
      document.getElementById("dash-modal-textarea").value = res.data.data.reply;
      const src = res.data.data.source === "nvidia_nim" ? "NVIDIA NIM" : res.data.data.source === "openai" ? "OpenAI" : "template";
      RMS.ui.toast.success(`AI reply generated via ${src}`);
    } catch {
      RMS.ui.toast.error("AI generation failed — check AI settings");
    } finally {
      btn.disabled = false;
      label.textContent = "Regenerate AI Reply";
    }
  });

  document.getElementById("dash-modal-save").addEventListener("click", async () => {
    const text = document.getElementById("dash-modal-textarea").value.trim();
    if (!text || !currentReview) return;
    const btn = document.getElementById("dash-modal-save");
    btn.disabled = true;
    try {
      await reviewsApi.reply(currentReview.id, text);
      RMS.ui.toast.success("Reply posted!");
      replyModal.hide();
      load();
    } catch {
      RMS.ui.toast.error("Failed to post reply");
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("dash-range").addEventListener("change", (e) => { range = e.target.value; load(); });

  load();
})();
