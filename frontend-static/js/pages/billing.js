(function () {
  const { escapeHtml } = RMS.format;
  const { billingApi } = RMS.api;
  const DEFAULT_BIZ_ID = "biz_default_001";

  const PLAN_ICON = { free: "bi-star", pro: "bi-lightning-charge", enterprise: "bi-building" };
  const PLAN_GRADIENT = { free: "linear-gradient(135deg,#64748b,#475569)", pro: "linear-gradient(135deg,#3b82f6,#7c3aed)", enterprise: "linear-gradient(135deg,#f59e0b,#ea580c)" };

  let billingInterval = "month";
  let plans = [];
  let currentPlanSlug = "free";

  function parseFeatures(f) {
    if (Array.isArray(f)) return f;
    try { return JSON.parse(f); } catch { return []; }
  }

  function planCardHtml(plan) {
    const isCurrent = plan.slug === currentPlanSlug;
    const isPro = plan.slug === "pro";
    const displayPrice = billingInterval === "year" ? Math.round(plan.price * 0.8) : plan.price;
    const features = parseFeatures(plan.features);
    return `
      <div class="col-md-4">
        <div class="card h-100 position-relative ${isPro ? "border-primary border-2 shadow" : "border-2"}">
          ${isPro ? `<span class="badge bg-primary position-absolute top-0 start-50 translate-middle">MOST POPULAR</span>` : ""}
          <div class="card-body d-flex flex-column">
            <div class="rms-stat-icon mb-3" style="width:3rem;height:3rem;background:${PLAN_GRADIENT[plan.slug] || PLAN_GRADIENT.free}"><i class="bi ${PLAN_ICON[plan.slug] || "bi-star"} text-white fs-5"></i></div>
            <h4 class="fw-bold">${escapeHtml(plan.name)}</h4>
            <div class="mb-3"><span class="fs-2 fw-bold">$${displayPrice}</span><span class="text-body-secondary small">/${billingInterval}</span></div>
            <div class="row g-2 text-center bg-body-tertiary rounded-3 p-2 mb-3">
              <div class="col-4"><div class="fw-bold small">${plan.reviewLimit >= 99999 ? "∞" : plan.reviewLimit}</div><div class="text-body-secondary" style="font-size:.65rem">Reviews</div></div>
              <div class="col-4"><div class="fw-bold small">${plan.locationLimit >= 50 ? "50+" : plan.locationLimit}</div><div class="text-body-secondary" style="font-size:.65rem">Locations</div></div>
              <div class="col-4"><div class="fw-bold small">${plan.userLimit >= 100 ? "100+" : plan.userLimit}</div><div class="text-body-secondary" style="font-size:.65rem">Users</div></div>
            </div>
            <ul class="list-unstyled flex-grow-1 small">
              ${features.map(f => `<li class="mb-2"><i class="bi bi-check2 text-success me-1"></i>${escapeHtml(f)}</li>`).join("")}
            </ul>
            <button class="btn ${isCurrent ? "btn-light" : isPro ? "btn-primary" : "btn-outline-secondary"} w-100 rms-plan-cta" data-plan-id="${plan.id}" ${isCurrent ? "disabled" : ""}>
              ${isCurrent ? '<i class="bi bi-check2 me-1"></i>Current Plan' : plan.price === 0 ? "Downgrade to Free" : `Upgrade to ${escapeHtml(plan.name)} <i class="bi bi-arrow-right ms-1"></i>`}
            </button>
          </div>
        </div>
      </div>`;
  }

  function renderPlans() {
    document.getElementById("bill-plans-grid").innerHTML = plans.map(planCardHtml).join("");
    document.querySelectorAll(".rms-plan-cta").forEach(btn => btn.addEventListener("click", () => checkout(btn.getAttribute("data-plan-id"), btn)));
  }

  async function checkout(planId, btn) {
    btn.disabled = true;
    try {
      const res = await billingApi.checkout(planId, DEFAULT_BIZ_ID);
      const data = res.data.data;
      if (data && data.url) location.href = data.url;
      else RMS.ui.toast.info("Stripe not configured — add STRIPE_SECRET_KEY to enable payments");
    } catch (err) {
      const msg = (err.response && err.response.data && err.response.data.error) || "Failed to create checkout session";
      if (msg.includes("not configured")) RMS.ui.toast.info("Add STRIPE_SECRET_KEY to .env to enable payments");
      else RMS.ui.toast.error(msg);
    } finally {
      btn.disabled = false;
    }
  }

  document.getElementById("bill-manage-sub").addEventListener("click", async () => {
    const btn = document.getElementById("bill-manage-sub");
    btn.disabled = true;
    try {
      const res = await billingApi.portal(DEFAULT_BIZ_ID);
      if (res.data.data && res.data.data.url) location.href = res.data.data.url;
    } catch {
      RMS.ui.toast.error("Customer portal unavailable — configure Stripe first");
    } finally {
      btn.disabled = false;
    }
  });

  document.querySelectorAll('input[name="billInterval"]').forEach(el => el.addEventListener("change", (e) => { billingInterval = e.target.value; renderPlans(); }));

  async function load() {
    try {
      const [plansRes, subRes] = await Promise.allSettled([billingApi.getPlans(), billingApi.getSubscription(DEFAULT_BIZ_ID)]);
      plans = plansRes.status === "fulfilled" ? plansRes.value.data.data : [];
      const subscription = subRes.status === "fulfilled" ? subRes.value.data.data : null;
      currentPlanSlug = (subscription && subscription.plan && subscription.plan.slug) || "free";

      if (subscription) {
        document.getElementById("bill-current-plan").classList.remove("d-none");
        document.getElementById("bill-plan-icon").style.background = PLAN_GRADIENT[currentPlanSlug] || PLAN_GRADIENT.free;
        document.getElementById("bill-plan-icon").innerHTML = `<i class="bi ${PLAN_ICON[currentPlanSlug] || "bi-star"} text-white"></i>`;
        document.getElementById("bill-plan-name").textContent = `${subscription.plan.name} Plan`;
        const statusBadge = document.getElementById("bill-plan-status");
        statusBadge.textContent = subscription.status.charAt(0).toUpperCase() + subscription.status.slice(1);
        statusBadge.className = "badge rounded-pill " + (subscription.status === "active" ? "text-bg-success-subtle text-success-emphasis" : "text-bg-warning-subtle text-warning-emphasis");
        document.getElementById("bill-plan-renews").textContent = subscription.currentPeriodEnd ? `Renews ${new Date(subscription.currentPeriodEnd).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}` : "";
        document.getElementById("bill-plan-price").innerHTML = `$${subscription.plan.price}<span class="fs-6 fw-normal text-body-secondary">/${subscription.plan.interval}</span>`;
        document.getElementById("bill-manage-sub").classList.toggle("d-none", currentPlanSlug === "free");
      }
      renderPlans();
    } catch {
      RMS.ui.toast.error("Failed to load billing information");
    }
  }

  load();
})();
