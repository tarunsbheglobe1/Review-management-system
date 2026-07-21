(function () {
  const { escapeHtml } = RMS.format;
  const { analyticsApi } = RMS.api;
  const RATING_COLORS = ["#22c55e", "#84cc16", "#eab308", "#f97316", "#ef4444"];
  const CHANNEL_META = [
    { key: "google", label: "Google", icon: "bi-star", color: "text-warning" },
    { key: "booking", label: "Booking.com", icon: "bi-globe2", color: "text-primary" },
    { key: "expedia", label: "Expedia", icon: "bi-globe2", color: "text-purple" },
    { key: "agoda", label: "Agoda", icon: "bi-globe2", color: "text-danger" },
    { key: "tripadvisor", label: "TripAdvisor", icon: "bi-globe2", color: "text-success" },
  ];

  let range = "7d";
  let trendChart, ratingChart, sentimentChart, radarChart, yoyChart;

  function statCardHtml(icon, color, bg, title, value, change) {
    const changeHtml = change !== undefined
      ? `<span class="badge rounded-pill ${change > 0 ? "text-bg-success-subtle text-success-emphasis" : change < 0 ? "text-bg-danger-subtle text-danger-emphasis" : "text-bg-secondary-subtle text-secondary-emphasis"}">${change > 0 ? "+" : ""}${Math.round(change)}%</span>`
      : "";
    return `<div class="col-6 col-lg-3"><div class="card h-100"><div class="card-body">
      <div class="d-flex align-items-start justify-content-between mb-2"><div class="rms-stat-icon ${bg}"><i class="bi ${icon} ${color}"></i></div>${changeHtml}</div>
      <div class="fs-3 fw-bold">${value}</div><div class="small text-body-secondary">${title}</div>
    </div></div></div>`;
  }

  function deepStatHtml(icon, color, bg, label, value, sub) {
    return `<div class="col-6 col-lg"><div class="card h-100"><div class="card-body">
      <div class="rms-stat-icon ${bg} mb-2" style="width:1.75rem;height:1.75rem"><i class="bi ${icon} ${color}" style="font-size:.8rem"></i></div>
      <div class="fw-bold">${value}</div><div class="small">${label}</div>
      ${sub ? `<div class="text-body-secondary" style="font-size:.7rem">${sub}</div>` : ""}
    </div></div></div>`;
  }

  async function load() {
    let summary = null;
    try { summary = (await analyticsApi.getSummary({ range })).data.data; } catch {}

    const hasData = summary && (summary.totalReviewsAllTime || 0) > 0;
    document.getElementById("an-empty-state").classList.toggle("d-none", !!hasData);
    document.getElementById("an-charts").classList.toggle("d-none", !hasData);

    const pendingReplies = (summary && summary.unrepliedCount) || 0;
    document.getElementById("an-stat-cards").innerHTML = [
      statCardHtml("bi-star", "text-warning", "bg-warning-subtle", "Total Reviews", summary ? summary.totalReviews : "—", summary ? summary.reviewGrowth : undefined),
      statCardHtml("bi-graph-up-arrow", "text-success", "bg-success-subtle", "Avg Rating", summary ? Number(summary.averageRating).toFixed(1) : "—"),
      statCardHtml("bi-chat-dots", "text-primary", "bg-primary-subtle", "Reply Rate", summary ? Math.round(summary.replyRate) + "%" : "—"),
      statCardHtml("bi-activity", "text-purple", "bg-primary-subtle", "Review Growth", summary ? `${summary.reviewGrowth >= 0 ? "+" : ""}${Math.round(summary.reviewGrowth)}%` : "—", summary ? summary.reviewGrowth : undefined),
    ].join("");

    if (summary) {
      const total = Math.max(summary.totalReviews, 1);
      document.getElementById("an-deep-stats").innerHTML = [
        deepStatHtml("bi-hand-thumbs-up", "text-success", "bg-success-subtle", "Positive Reviews", summary.positiveCount, `${Math.round((summary.positiveCount / total) * 100)}% of total`),
        deepStatHtml("bi-hand-thumbs-down", "text-danger", "bg-danger-subtle", "Negative Reviews", summary.negativeCount, `${Math.round((summary.negativeCount / total) * 100)}% of total`),
        deepStatHtml("bi-clock", pendingReplies > 10 ? "text-danger" : pendingReplies > 0 ? "text-warning" : "text-success", pendingReplies > 10 ? "bg-danger-subtle" : pendingReplies > 0 ? "bg-warning-subtle" : "bg-success-subtle", "Pending Replies", pendingReplies, pendingReplies > 0 ? "Needs attention" : "All replied"),
        deepStatHtml("bi-check-circle", "text-primary", "bg-primary-subtle", "Replied Reviews", summary.repliedCount, `${Math.round(summary.replyRate)}% reply rate`),
        deepStatHtml("bi-clock-history", "text-info", "bg-info-subtle", "Avg Reply Time", summary.avgReplyTimeHours != null ? (summary.avgReplyTimeHours < 24 ? `${summary.avgReplyTimeHours}h` : `${Math.round(summary.avgReplyTimeHours / 24 * 10) / 10}d`) : "—", summary.avgReplyTimeHours != null ? "From review to reply" : "No replies yet"),
      ].join("");

      if (summary.channels) {
        const totalChannel = CHANNEL_META.reduce((a, c) => a + (summary.channels[c.key] ? summary.channels[c.key].totalReviews : 0), 0);
        document.getElementById("an-channel-card").classList.toggle("d-none", totalChannel === 0);
        document.getElementById("an-channel-grid").innerHTML = CHANNEL_META.map(c => {
          const cs = summary.channels[c.key];
          return `<div class="col-sm-6 col-lg-4"><div class="d-flex align-items-center gap-2 p-2 border rounded-3">
            <i class="bi ${c.icon} ${c.color} fs-5"></i>
            <div class="flex-grow-1 min-w-0"><div class="small fw-semibold">${c.label}</div>
            <div class="text-body-secondary" style="font-size:.7rem">${cs && cs.totalReviews > 0 ? `${cs.totalReviews} review${cs.totalReviews === 1 ? "" : "s"} · ${cs.averageRating.toFixed(1)}★ avg · ${Math.round(cs.replyRate)}% replied` : "No reviews yet"}</div></div>
          </div></div>`;
        }).join("");
      }

      document.getElementById("an-urgency-banner").classList.toggle("d-none", pendingReplies <= 5);
      if (pendingReplies > 5) document.getElementById("an-urgency-text").textContent = `${pendingReplies} reviews need a reply`;
    }

    if (!hasData) return;

    const [trends, ratingDist, keywords, monthlyComp] = await Promise.all([
      analyticsApi.getTrends("1y").then(r => r.data.data).catch(() => []),
      analyticsApi.getRatingDistribution({ range }).then(r => r.data.data).catch(() => []),
      analyticsApi.getKeywords().then(r => r.data.data).catch(() => []),
      analyticsApi.getMonthlyComparison().then(r => r.data.data).catch(() => []),
    ]);

    if (trendChart) trendChart.destroy();
    trendChart = new Chart(document.getElementById("an-trend-chart"), {
      data: {
        labels: trends.map(t => t.date),
        datasets: [
          { type: "bar", label: "Reviews", data: trends.map(t => t.reviews), backgroundColor: "rgba(99,102,241,.35)", yAxisID: "y" },
          { type: "line", label: "Avg Rating", data: trends.map(t => t.avgRating), borderColor: "#f59e0b", yAxisID: "y1", tension: 0.3, pointRadius: 0 },
        ],
      },
      options: { scales: { y: { position: "left" }, y1: { position: "right", min: 1, max: 5, grid: { drawOnChartArea: false } } } },
    });

    if (ratingChart) ratingChart.destroy();
    ratingChart = new Chart(document.getElementById("an-rating-chart"), {
      type: "bar",
      data: { labels: ratingDist.map(r => r.rating + "★"), datasets: [{ data: ratingDist.map(r => r.count), backgroundColor: ratingDist.map((_, i) => RATING_COLORS[i] || "#94a3b8") }] },
      options: { indexAxis: "y", plugins: { legend: { display: false } } },
    });

    if (sentimentChart) sentimentChart.destroy();
    sentimentChart = new Chart(document.getElementById("an-sentiment-chart"), {
      type: "bar",
      data: { labels: trends.map(t => t.date), datasets: [
        { label: "Positive", data: trends.map(t => t.positive), backgroundColor: "#22c55e" },
        { label: "Neutral", data: trends.map(t => t.neutral), backgroundColor: "#94a3b8" },
        { label: "Negative", data: trends.map(t => t.negative), backgroundColor: "#ef4444" },
      ] },
      options: { scales: { x: { stacked: true }, y: { stacked: true } } },
    });

    if (summary) {
      const radarData = [
        { subject: "Response Rate", value: Math.min(100, Math.round(summary.replyRate)) },
        { subject: "Avg Rating", value: Math.round((summary.averageRating / 5) * 100) },
        { subject: "Sentiment", value: summary.totalReviews > 0 ? Math.round((summary.positiveCount / summary.totalReviews) * 100) : 0 },
        { subject: "Growth", value: Math.min(100, Math.max(0, Math.round(50 + summary.reviewGrowth))) },
        { subject: "Engagement", value: Math.min(100, Math.round(summary.replyRate * 0.9)) },
        { subject: "Visibility", value: Math.min(100, Math.round((summary.totalReviews / 10) + 50)) },
      ];
      if (radarChart) radarChart.destroy();
      radarChart = new Chart(document.getElementById("an-radar-chart"), {
        type: "radar",
        data: { labels: radarData.map(r => r.subject), datasets: [{ label: "Score", data: radarData.map(r => r.value), borderColor: "#6366f1", backgroundColor: "rgba(99,102,241,.2)" }] },
        options: { scales: { r: { min: 0, max: 100, ticks: { display: false } } }, plugins: { legend: { display: false } } },
      });
    }

    if (yoyChart) yoyChart.destroy();
    yoyChart = new Chart(document.getElementById("an-yoy-chart"), {
      type: "bar",
      data: { labels: monthlyComp.map(m => m.month), datasets: [
        { label: "This Year", data: monthlyComp.map(m => m.thisYear), backgroundColor: "#6366f1" },
        { label: "Last Year", data: monthlyComp.map(m => m.lastYear), backgroundColor: "rgba(99,102,241,.3)" },
      ] },
    });

    const keywordsEl = document.getElementById("an-keywords");
    if (keywords.length === 0) {
      keywordsEl.innerHTML = `<p class="text-body-secondary small text-center py-4">No keyword data yet</p>`;
    } else {
      const max = keywords[0].count || 1;
      keywordsEl.innerHTML = keywords.slice(0, 8).map(kw => {
        const pct = Math.round((kw.count / max) * 100);
        const color = kw.sentiment === "positive" ? "#22c55e" : kw.sentiment === "negative" ? "#ef4444" : "#94a3b8";
        return `<div class="d-flex align-items-center gap-2 mb-2">
          <span class="text-body-secondary small text-truncate text-capitalize" style="width:80px" title="${escapeHtml((kw.channels || []).join(", "))}">${escapeHtml(kw.word)}</span>
          <div class="flex-grow-1 bg-body-tertiary rounded-pill" style="height:8px"><div class="rounded-pill" style="height:8px;width:${pct}%;background:${color}"></div></div>
          <span class="small fw-medium" style="width:24px;text-align:right">${kw.count}</span>
        </div>`;
      }).join("");
    }

    if (summary && summary.totalReviews > 0) {
      document.getElementById("an-insights-card").classList.remove("d-none");
      const insights = [
        { icon: "bi-graph-up-arrow", color: "text-success", bg: "bg-success-subtle", title: "Review Growth",
          text: summary.reviewGrowth >= 0 ? `Review volume is up ${Math.round(summary.reviewGrowth)}% compared to the previous period.` : `Review volume is down ${Math.abs(Math.round(summary.reviewGrowth))}% compared to the previous period.` },
        { icon: "bi-chat-dots", color: "text-primary", bg: "bg-primary-subtle", title: "Reply Rate",
          text: summary.replyRate >= 80 ? `Your reply rate of ${Math.round(summary.replyRate)}% is excellent.` : `Your reply rate is ${Math.round(summary.replyRate)}%. Aim for 80%+ using AI-generated replies.` },
        { icon: "bi-star", color: "text-warning", bg: "bg-warning-subtle", title: "Rating Health",
          text: summary.averageRating >= 4.5 ? `Excellent average rating of ${summary.averageRating.toFixed(1)}.` : `Your average rating is ${summary.averageRating.toFixed(1)}. Focus on addressing negative feedback.` },
        { icon: summary.negativeCount > summary.positiveCount * 0.2 ? "bi-graph-down-arrow" : "bi-graph-up-arrow", color: summary.negativeCount > summary.positiveCount * 0.2 ? "text-danger" : "text-success", bg: summary.negativeCount > summary.positiveCount * 0.2 ? "bg-danger-subtle" : "bg-success-subtle", title: "Sentiment Overview",
          text: `${summary.positiveCount} positive, ${summary.neutralCount} neutral, ${summary.negativeCount} negative reviews.` },
      ];
      document.getElementById("an-insights").innerHTML = insights.map(ins => `
        <div class="col-md-6"><div class="d-flex gap-2 p-2 bg-body rounded-3">
          <div class="rms-stat-icon ${ins.bg}" style="width:2rem;height:2rem"><i class="bi ${ins.icon} ${ins.color}" style="font-size:.85rem"></i></div>
          <div><div class="small fw-semibold">${ins.title}</div><div class="text-body-secondary small">${ins.text}</div></div>
        </div></div>`).join("");
    }
  }

  document.querySelectorAll("#an-range button").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll("#an-range button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    range = btn.getAttribute("data-range");
    load();
  }));

  load();
})();
