// Bootstrap Toast helper (sonner replacement) + a shared confirm() modal.
(function () {
  function ensureToastContainer() {
    let el = document.getElementById("rms-toast-container");
    if (!el) {
      el = document.createElement("div");
      el.id = "rms-toast-container";
      el.className = "toast-container position-fixed top-0 end-0 p-3";
      el.style.zIndex = 1080;
      document.body.appendChild(el);
    }
    return el;
  }

  function toast(variant, title, description) {
    const container = ensureToastContainer();
    const iconMap = { success: "bi-check-circle-fill text-success", error: "bi-x-circle-fill text-danger", info: "bi-info-circle-fill text-primary" };
    const el = document.createElement("div");
    el.className = "toast align-items-center border-0 shadow";
    el.setAttribute("role", "alert");
    el.innerHTML = `
      <div class="d-flex">
        <div class="toast-body">
          <div class="d-flex align-items-start gap-2">
            <i class="bi ${iconMap[variant] || iconMap.info} mt-1"></i>
            <div>
              <div class="fw-semibold">${RMS.format.escapeHtml(title)}</div>
              ${description ? `<div class="small text-body-secondary">${RMS.format.escapeHtml(description)}</div>` : ""}
            </div>
          </div>
        </div>
        <button type="button" class="btn-close me-2 m-auto" data-bs-dismiss="toast"></button>
      </div>`;
    container.appendChild(el);
    const bsToast = new bootstrap.Toast(el, { delay: 4000 });
    bsToast.show();
    el.addEventListener("hidden.bs.toast", () => el.remove());
  }

  function confirmModal(message, opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      let modalEl = document.getElementById("rms-confirm-modal");
      if (modalEl) modalEl.remove();
      modalEl = document.createElement("div");
      modalEl.id = "rms-confirm-modal";
      modalEl.className = "modal fade";
      modalEl.innerHTML = `
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title">${opts.title ? RMS.format.escapeHtml(opts.title) : "Please confirm"}</h5>
              <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body">${RMS.format.escapeHtml(message)}</div>
            <div class="modal-footer">
              <button type="button" class="btn btn-outline-secondary" data-action="cancel" data-bs-dismiss="modal">Cancel</button>
              <button type="button" class="btn ${opts.danger ? "btn-danger" : "btn-primary"}" data-action="confirm">${opts.confirmLabel || "Confirm"}</button>
            </div>
          </div>
        </div>`;
      document.body.appendChild(modalEl);
      const bsModal = new bootstrap.Modal(modalEl);
      let resolved = false;
      modalEl.querySelector('[data-action="confirm"]').addEventListener("click", () => {
        resolved = true;
        bsModal.hide();
        resolve(true);
      });
      modalEl.addEventListener("hidden.bs.modal", () => {
        modalEl.remove();
        if (!resolved) resolve(false);
      });
      bsModal.show();
    });
  }

  window.RMS = window.RMS || {};
  window.RMS.ui = {
    toast: {
      success: (title, description) => toast("success", title, description),
      error: (title, description) => toast("error", title, description),
      info: (title, description) => toast("info", title, description),
    },
    confirm: confirmModal,
  };
})();
