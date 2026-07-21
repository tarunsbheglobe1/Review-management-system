(function () {
  const { escapeHtml } = RMS.format;
  const { analyticsApi } = RMS.api;
  const RANGES = { "7d": "Last 7 Days", "15d": "Last 15 Days", thisMonth: "This Month", lastMonth: "Last Month", thisYear: "This Year", lastYear: "Last Year", all: "All Time" };
  const CHANNELS = [
    { key: "google", label: "Google" }, { key: "booking", label: "Booking.com" },
    { key: "expedia", label: "Expedia" }, { key: "agoda", label: "Agoda" }, { key: "tripadvisor", label: "TripAdvisor" },
  ];
  let range = "7d";
  let trendChart;

  function formatReplyTime(hours) {
    if (hours == null) return "—";
    if (hours < 24) return `${hours}h`;
    return `${Math.round((hours / 24) * 10) / 10}d`;
  }

  function statCardHtml(icon, color, bg, title, value, desc) {
    return `<div class="col-6 col-lg"><div class="card h-100"><div class="card-body">
      <div class="rms-stat-icon ${bg} mb-2"><i class="bi ${icon} ${color}"></i></div>
      <div class="fs-4 fw-bold">${value}</div><div class="small text-body-secondary">${title}</div>
      <div class="text-body-secondary" style="font-size:.7rem">${desc}</div>
    </div></div></div>`;
  }

  async function load() {
    const rangeLabel = RANGES[range];
    let summary = null;
    try { summary = (await analyticsApi.getSummary({ range })).data.data; } catch {}
    const hasData = summary && (summary.totalReviewsAllTime || 0) > 0;
    document.getElementById("rep-empty-state").classList.toggle("d-none", !!hasData);
    document.getElementById("rep-content").classList.toggle("d-none", !hasData);
    document.getElementById("rep-export").disabled = !hasData;
    if (!summary) return;

    document.getElementById("rep-stat-cards").innerHTML = [
      statCardHtml("bi-star", "text-warning", "bg-warning-subtle", "Total Reviews", summary.totalReviews, rangeLabel),
      statCardHtml("bi-graph-up-arrow", "text-success", "bg-success-subtle", "Average Rating", Number(summary.averageRating).toFixed(1), rangeLabel),
      statCardHtml("bi-chat-dots", "text-primary", "bg-primary-subtle", "Reply Rate", Math.round(summary.replyRate) + "%", `${summary.repliedCount} of ${summary.totalReviews} replied`),
      statCardHtml("bi-clock", "text-info", "bg-info-subtle", "Avg Reply Time", formatReplyTime(summary.avgReplyTimeHours), "Review to reply"),
      statCardHtml("bi-hand-thumbs-up", "text-success", "bg-success-subtle", "Sentiment Split", `${summary.positiveCount} / ${summary.negativeCount}`, "Positive / Negative"),
    ].join("");

    document.getElementById("rep-channel-subtitle").textContent = `${rangeLabel} — every connected channel, side by side`;
    document.getElementById("rep-channel-tbody").innerHTML = CHANNELS.map(({ key, label }) => {
      const c = summary.channels && summary.channels[key];
      return `<tr>
        <td class="fw-medium">${label}</td>
        <td class="text-end">${(c && c.totalReviews) || 0}</td>
        <td class="text-end text-body-secondary">${c && c.totalReviews > 0 ? c.averageRating.toFixed(1) : "—"}</td>
        <td class="text-end text-body-secondary">${(c && c.positiveCount) || 0}</td>
        <td class="text-end text-body-secondary">${(c && c.negativeCount) || 0}</td>
        <td class="text-end text-body-secondary">${c && c.totalReviews > 0 ? Math.round(c.replyRate) + "%" : "—"}</td>
        <td class="text-end text-body-secondary">${formatReplyTime(c && c.avgReplyTimeHours)}</td>
      </tr>`;
    }).join("") + `<tr class="fw-semibold border-top">
      <td>Total</td><td class="text-end">${summary.totalReviews}</td><td class="text-end">${Number(summary.averageRating).toFixed(1)}</td>
      <td class="text-end">${summary.positiveCount}</td><td class="text-end">${summary.negativeCount}</td>
      <td class="text-end">${Math.round(summary.replyRate)}%</td><td class="text-end">${formatReplyTime(summary.avgReplyTimeHours)}</td>
    </tr>`;

    document.getElementById("rep-rating-subtitle").textContent = rangeLabel;
    try {
      const ratingDist = (await analyticsApi.getRatingDistribution({ range })).data.data || [];
      document.getElementById("rep-rating-tbody").innerHTML = ratingDist.map(r => `<tr>
        <td>${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</td><td class="text-end">${r.count}</td><td class="text-end text-body-secondary">${r.percentage}%</td>
      </tr>`).join("");
    } catch {}

    try {
      const keywords = (await analyticsApi.getKeywords()).data.data || [];
      const kwEl = document.getElementById("rep-keywords");
      kwEl.innerHTML = keywords.length === 0 ? `<p class="text-body-secondary small text-center py-4">No keyword data yet</p>` :
        keywords.slice(0, 10).map(kw => `<div class="d-flex align-items-center justify-content-between mb-1">
          <span class="small text-capitalize">${escapeHtml(kw.word)}</span>
          <span class="small text-body-secondary"><i class="bi ${kw.sentiment === "positive" ? "bi-hand-thumbs-up text-success" : "bi-hand-thumbs-down text-danger"} me-1"></i>${kw.count} mentions</span>
        </div>`).join("");
    } catch {}

    try {
      const trends = (await analyticsApi.getTrends("1y")).data.data || [];
      if (trendChart) trendChart.destroy();
      const ctx = document.getElementById("rep-trend-chart").getContext("2d");
      const gradient = ctx.createLinearGradient(0, 0, 0, 200);
      gradient.addColorStop(0, "rgba(99,102,241,.25)");
      gradient.addColorStop(1, "rgba(99,102,241,0)");
      trendChart = new Chart(ctx, {
        type: "line",
        data: { labels: trends.map(t => t.date), datasets: [{ label: "Reviews", data: trends.map(t => t.reviews), borderColor: "#6366f1", backgroundColor: gradient, fill: true, tension: 0.3, pointRadius: 2 }] },
        options: { plugins: { legend: { display: false } } },
      });
    } catch {}
  }

  document.getElementById("rep-range").addEventListener("change", (e) => { range = e.target.value; load(); });
  document.getElementById("rep-export").addEventListener("click", async () => {
    try {
      const res = await analyticsApi.exportCsv(range);
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a"); a.href = url; a.download = `review-report-${range}-${Date.now()}.csv`; a.click();
      URL.revokeObjectURL(url);
      RMS.ui.toast.success("Report exported");
    } catch { RMS.ui.toast.error("Export failed"); }
  });

  load();
})();
