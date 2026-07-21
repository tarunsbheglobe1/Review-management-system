(function () {
  const { escapeHtml, starRatingHtml, truncateText } = RMS.format;
  const { aiApi } = RMS.api;

  const TONES = [
    { value: "professional", label: "Professional", emoji: "💼", desc: "Formal and business-appropriate" },
    { value: "friendly", label: "Friendly", emoji: "😊", desc: "Warm and conversational" },
    { value: "formal", label: "Formal", emoji: "📋", desc: "Highly formal and respectful" },
    { value: "luxury", label: "Luxury Hotel", emoji: "👑", desc: "Premium, elegant hospitality tone" },
    { value: "hospitality", label: "Hospitality", emoji: "🏨", desc: "Industry-specific warm service tone" },
    { value: "empathetic", label: "Empathetic", emoji: "🤝", desc: "Understanding and compassionate" },
  ];
  const SAMPLE_REVIEWS = [
    { rating: 5, text: "Absolutely incredible stay! Best hotel I've ever visited. The staff was exceptional, the rooms were immaculate, and the food was divine. Will definitely return!", name: "Sarah Johnson" },
    { rating: 2, text: "Very disappointing experience. The room was not clean, the AC barely worked, and the service was slow. Expected much better for this price.", name: "Michael Chen" },
    { rating: 4, text: "Great hotel overall. The location is perfect and the breakfast was outstanding. Minor issues with the WiFi speed but staff resolved it quickly.", name: "Emma Williams" },
    { rating: 1, text: "Terrible experience from start to finish. Noisy room, rude staff, and the checkout took over an hour. Never coming back.", name: "David Martinez" },
  ];

  let selectedTone = "professional";
  let history = [];

  document.getElementById("air-samples").innerHTML = SAMPLE_REVIEWS.map((s, i) => `
    <div class="col-6"><button class="btn btn-light w-100 h-100 text-start p-2 rms-sample-btn" data-idx="${i}">
      ${starRatingHtml(s.rating, 11)}
      <p class="text-body-secondary small mb-0 mt-1">${escapeHtml(truncateText(s.text, 70))}</p>
    </button></div>`).join("");
  document.querySelectorAll(".rms-sample-btn").forEach(btn => btn.addEventListener("click", () => loadSample(SAMPLE_REVIEWS[+btn.getAttribute("data-idx")])));

  function loadSample(s) {
    document.getElementById("air-text").value = s.text;
    document.getElementById("air-name").value = s.name;
    document.getElementById("air-rating").value = String(s.rating);
    showState("empty");
  }
  loadSample(SAMPLE_REVIEWS[0]);

  function renderTones() {
    document.getElementById("air-tones").innerHTML = TONES.map(t => `
      <div class="col-6"><button class="btn ${t.value === selectedTone ? "btn-primary" : "btn-outline-secondary"} w-100 h-100 text-start p-2 rms-tone-btn" data-tone="${t.value}">
        <span class="me-1">${t.emoji}</span><strong class="small">${t.label}</strong>
        <div class="small ${t.value === selectedTone ? "" : "text-body-secondary"}" style="font-size:.65rem">${t.desc}</div>
      </button></div>`).join("");
    document.querySelectorAll(".rms-tone-btn").forEach(btn => btn.addEventListener("click", () => { selectedTone = btn.getAttribute("data-tone"); renderTones(); }));
  }
  renderTones();

  function showState(state) {
    ["empty", "loading", "error", "result"].forEach(s => document.getElementById(`air-output-${s}`).classList.toggle("d-none", s !== state));
    document.getElementById("air-reply-actions").classList.toggle("d-none", state !== "result");
  }

  document.getElementById("air-generate").addEventListener("click", generate);
  document.getElementById("air-regenerate").addEventListener("click", generate);

  async function generate() {
    const reviewText = document.getElementById("air-text").value.trim();
    if (!reviewText) return;
    showState("loading");
    document.getElementById("air-generate").disabled = true;
    try {
      const res = await aiApi.generateReply({
        reviewText,
        rating: +document.getElementById("air-rating").value,
        reviewerName: document.getElementById("air-name").value,
        tone: selectedTone,
        instructions: document.getElementById("air-instructions").value || undefined,
      });
      const reply = res.data.data.reply || "";
      document.getElementById("air-result-textarea").value = reply;
      document.getElementById("air-char-count").textContent = `${reply.length} characters`;
      document.getElementById("air-reply-tone-badge").textContent = `${selectedTone} tone`;
      showState("result");
      history.unshift({ tone: selectedTone, reply, timestamp: new Date().toISOString() });
      history = history.slice(0, 5);
      renderHistory();
      RMS.ui.toast.success("AI reply generated!", `Using ${selectedTone} tone`);
    } catch (err) {
      const msg = (err.response && err.response.data && err.response.data.error) || "Failed to generate reply. Check your OpenAI API key in Settings.";
      document.getElementById("air-error-message").textContent = msg;
      showState("error");
      RMS.ui.toast.error("Generation failed", msg);
    } finally {
      document.getElementById("air-generate").disabled = false;
    }
  }

  function renderHistory() {
    const card = document.getElementById("air-history-card");
    card.classList.toggle("d-none", history.length === 0);
    document.getElementById("air-history").innerHTML = history.map((h, i) => `
      <button class="btn btn-light w-100 text-start d-flex align-items-center gap-2 mb-1 rms-history-item" data-idx="${i}">
        <i class="bi bi-stars text-primary"></i>
        <div class="flex-grow-1 min-w-0"><div class="small fw-medium text-capitalize">${h.tone} tone</div><div class="text-body-secondary small text-truncate">${escapeHtml(h.reply.substring(0, 60))}...</div></div>
      </button>`).join("");
    document.querySelectorAll(".rms-history-item").forEach(btn => btn.addEventListener("click", () => {
      const h = history[+btn.getAttribute("data-idx")];
      document.getElementById("air-result-textarea").value = h.reply;
      document.getElementById("air-char-count").textContent = `${h.reply.length} characters`;
      document.getElementById("air-reply-tone-badge").textContent = `${h.tone} tone`;
      showState("result");
    }));
  }

  function copyReply() {
    navigator.clipboard.writeText(document.getElementById("air-result-textarea").value);
    RMS.ui.toast.success("Copied to clipboard!");
  }
  document.getElementById("air-copy").addEventListener("click", copyReply);
  document.getElementById("air-copy-2").addEventListener("click", copyReply);
  document.getElementById("air-clear").addEventListener("click", () => showState("empty"));

  showState("empty");
})();
