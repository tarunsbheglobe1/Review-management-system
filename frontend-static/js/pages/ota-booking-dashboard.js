(function () {
  const { escapeHtml } = RMS.format;
  const { bookingComApi, propertiesApi } = RMS.api;
  const COLORS = ["#3b82f6", "#8b5cf6", "#10b981", "#f59e0b", "#ef4444", "#06b6d4"];
  let hotelId = "";
  let starChart, trendChart, countryChart, languageChart;

  function statCardHtml(icon, label, value) {
    return `<div class="col-6 col-lg-3"><div class="card h-100"><div class="card-body">
      <div class="d-flex align-items-center gap-2 mb-1"><i class="bi ${icon}"></i><span class="small text-body-secondary">${label}</span></div>
      <div class="fs-5 fw-bold">${value}</div>
    </div></div></div>`;
  }

  async function loadProperties() {
    try {
      const r = await propertiesApi.getAll();
      const { properties = [] } = r.data.data || {};
      const sel = document.getElementById("bk-hotel-select");
      properties.forEach(p => {
        const opt = document.createElement("option");
        opt.value = p.id; opt.textContent = p.name;
        sel.appendChild(opt);
      });
    } catch {}
  }

  async function load() {
    const content = document.getElementById("bk-content");
    content.style.opacity = 0.5;
    try {
      const res = await bookingComApi.getDashboard(hotelId ? { hotelId } : undefined);
      const data = res.data.data;
      content.style.opacity = 1;

      document.getElementById("bk-stat-cards").innerHTML = [
        statCardHtml("bi-star text-warning", "Overall Score", `${data.overallScore}/10`),
        statCardHtml("bi-chat-dots text-primary", "Total Reviews", data.totalReviews),
        statCardHtml("bi-hand-thumbs-up text-success", "Positive Reviews", `${data.positiveReviews} (${data.positiveReviewPercentage}%)`),
        statCardHtml("bi-hand-thumbs-down text-danger", "Negative Reviews", `${data.negativeReviews} (${data.negativeReviewPercentage}%)`),
        statCardHtml("bi-chat text-purple", "Unanswered", data.unansweredReviews),
        statCardHtml("bi-chat-square-text text-success", "Replied", `${data.repliedReviews} (${data.replyRatePercent}%)`),
        statCardHtml("bi-graph-up text-primary", "Today / Week / Month", `${data.todayReviews} / ${data.weekReviews} / ${data.monthReviews}`),
        statCardHtml("bi-star-fill text-warning", "Avg Rating", `${data.averageRating}/10`),
      ].join("");

      if (data.categoryScores) {
        document.getElementById("bk-category-scores-card").classList.remove("d-none");
        document.getElementById("bk-category-scores").innerHTML = Object.entries(data.categoryScores).map(([k, v]) => `
          <div class="col-4 col-sm-2"><div class="bg-body-tertiary rounded-3 p-2">
            <div class="text-uppercase text-body-secondary" style="font-size:.6rem">${escapeHtml(k)}</div>
            <div class="fw-semibold small">${v == null ? "-" : escapeHtml(String(v))}</div>
          </div></div>`).join("");
      }

      const starData = ["5", "4", "3", "2", "1"].map(s => ({ star: s + "★", count: (data.starBuckets && data.starBuckets[s]) || 0 }));
      if (starChart) starChart.destroy();
      starChart = new Chart(document.getElementById("bk-star-chart"), {
        type: "bar", data: { labels: starData.map(s => s.star), datasets: [{ data: starData.map(s => s.count), backgroundColor: COLORS }] },
        options: { plugins: { legend: { display: false } } },
      });

      if (trendChart) trendChart.destroy();
      trendChart = new Chart(document.getElementById("bk-trend-chart"), {
        type: "line",
        data: { labels: (data.averageScoreTrend || []).map(t => t.date), datasets: [{ data: (data.averageScoreTrend || []).map(t => t.averageScore), borderColor: "#3b82f6", tension: 0.3, pointRadius: 0 }] },
        options: { plugins: { legend: { display: false } }, scales: { y: { min: 0, max: 10 } } },
      });

      const countryData = (data.countryDistribution || []).slice(0, 8);
      if (countryChart) countryChart.destroy();
      countryChart = new Chart(document.getElementById("bk-country-chart"), {
        type: "pie", data: { labels: countryData.map(c => c.label), datasets: [{ data: countryData.map(c => c.count), backgroundColor: COLORS }] },
      });

      const langData = (data.languageDistribution || []).slice(0, 8);
      if (languageChart) languageChart.destroy();
      languageChart = new Chart(document.getElementById("bk-language-chart"), {
        type: "pie", data: { labels: langData.map(c => c.label), datasets: [{ data: langData.map(c => c.count), backgroundColor: COLORS }] },
      });

      function keywordListHtml(items, tone) {
        if (!items || !items.length) return `<p class="text-body-secondary small">Not enough data yet.</p>`;
        return `<div class="d-flex flex-wrap gap-2">${items.map(k => `<span class="badge rounded-pill text-bg-${tone}-subtle text-${tone}-emphasis">${escapeHtml(k.keyword)} · ${k.count}</span>`).join("")}</div>`;
      }
      document.getElementById("bk-complaints").innerHTML = keywordListHtml(data.topComplaints, "danger");
      document.getElementById("bk-compliments").innerHTML = keywordListHtml(data.topPositiveKeywords, "success");

      const recent = data.recentReviews || [];
      document.getElementById("bk-recent-reviews").innerHTML = recent.length
        ? recent.map(r => `
          <a href="/ota/booking/review-detail.html?id=${r.id}" class="d-flex align-items-center justify-content-between py-2 text-decoration-none border-bottom rms-bk-recent-row">
            <div class="min-w-0"><div class="small fw-medium text-truncate">${escapeHtml(r.guestName)}</div><div class="text-body-secondary small text-truncate">${escapeHtml(r.headline || r.positiveReview || r.negativeReview || "No comment")}</div></div>
            <span class="fw-semibold text-warning flex-shrink-0 ms-3">${r.overallScore}/10</span>
          </a>`).join("")
        : `<p class="text-body-secondary small py-3">No reviews yet.</p>`;
    } catch {
      content.style.opacity = 1;
      RMS.ui.toast.error("Failed to load Booking.com dashboard");
    }
  }

  document.getElementById("bk-hotel-select").addEventListener("change", (e) => { hotelId = e.target.value; load(); });

  function triggerSync(full) {
    RMS.bookingSync.start(hotelId, full,
      (progress) => { document.getElementById("bk-sync-progress").innerHTML = RMS.bookingSync.progressHtml(progress); },
      () => { document.getElementById("bk-sync-progress").innerHTML = ""; load(); }
    );
    document.getElementById("bk-sync-progress").innerHTML = RMS.bookingSync.progressHtml(null);
  }
  document.getElementById("bk-sync-latest").addEventListener("click", () => triggerSync(false));
  document.getElementById("bk-sync-latest-2").addEventListener("click", (e) => { e.preventDefault(); triggerSync(false); });
  document.getElementById("bk-sync-all").addEventListener("click", (e) => { e.preventDefault(); triggerSync(true); });

  loadProperties();
  load();
})();
