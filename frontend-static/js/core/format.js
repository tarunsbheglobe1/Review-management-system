// Small formatting helpers — vanilla-JS replacements for lib/utils.ts.
(function () {
  function formatRelativeTime(date) {
    const d = typeof date === "string" ? new Date(date) : date;
    const seconds = Math.round((d.getTime() - Date.now()) / 1000);
    const abs = Math.abs(seconds);
    const units = [
      ["year", 31536000], ["month", 2592000], ["week", 604800],
      ["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1],
    ];
    for (const [unit, secs] of units) {
      if (abs >= secs || unit === "second") {
        const value = Math.round(seconds / secs);
        try {
          return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(value, unit);
        } catch {
          return unit === "second" && abs < 10 ? "just now" : `${Math.abs(value)} ${unit}${Math.abs(value) === 1 ? "" : "s"} ago`;
        }
      }
    }
    return "";
  }

  function formatDate(date, opts) {
    const d = typeof date === "string" ? new Date(date) : date;
    return d.toLocaleDateString("en-US", opts || { month: "short", day: "numeric", year: "numeric" });
  }

  function debounce(fn, delay) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function getInitials(name) {
    if (!name) return "?";
    return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
  }

  function formatNumber(num) {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + "M";
    if (num >= 1000) return (num / 1000).toFixed(1) + "K";
    return String(num);
  }

  function truncateText(text, maxLength) {
    if (!text) return "";
    if (text.length <= maxLength) return text;
    return text.slice(0, maxLength).trim() + "...";
  }

  function starRatingHtml(rating, size) {
    size = size || 16;
    let html = `<span class="d-inline-flex align-items-center gap-1">`;
    for (let i = 1; i <= 5; i++) {
      const filled = i <= Math.round(rating);
      html += `<i class="bi ${filled ? "bi-star-fill text-warning" : "bi-star text-body-tertiary"}" style="font-size:${size}px"></i>`;
    }
    html += `</span>`;
    return html;
  }

  const SENTIMENT_CONFIG = {
    positive: { label: "Positive", cls: "text-bg-success-subtle text-success-emphasis border border-success-subtle", icon: "bi-graph-up-arrow" },
    negative: { label: "Negative", cls: "text-bg-danger-subtle text-danger-emphasis border border-danger-subtle", icon: "bi-graph-down-arrow" },
    neutral:  { label: "Neutral",  cls: "text-bg-secondary-subtle text-secondary-emphasis border border-secondary-subtle", icon: "bi-dash" },
  };

  function sentimentBadgeHtml(sentiment, size) {
    const cfg = SENTIMENT_CONFIG[(sentiment || "neutral").toLowerCase()] || SENTIMENT_CONFIG.neutral;
    const small = size === "sm";
    return `<span class="badge rounded-pill ${cfg.cls} ${small ? "fs-7" : ""} d-inline-flex align-items-center gap-1" style="font-size:${small ? "0.7rem" : "0.75rem"}">
      <i class="bi ${cfg.icon}"></i>${cfg.label}
    </span>`;
  }

  window.RMS = window.RMS || {};
  window.RMS.format = {
    formatRelativeTime, formatDate, debounce, escapeHtml,
    getInitials, formatNumber, truncateText, starRatingHtml, sentimentBadgeHtml,
  };
})();
