// Shared "Sync Latest / Sync All" trigger-then-poll logic for the
// Booking.com dashboard + reviews list pages — port of lib/useBookingSync.ts.
(function () {
  const POLL_MS = 2000;

  function startBookingSync(hotelId, full, onUpdate, onDone) {
    const { bookingComApi } = RMS.api;
    let pollTimer = null;
    const triggerTime = Date.now();

    bookingComApi.sync(hotelId || undefined, full).then(() => {
      RMS.ui.toast.info(full ? "Full review sync started — this can take a while for large properties." : "Sync started…");
      poll();
    }).catch((err) => {
      RMS.ui.toast.error((err.response && err.response.data && err.response.data.error) || "Failed to start Booking.com sync");
    });

    function poll() {
      pollTimer = setInterval(async () => {
        try {
          const res = await bookingComApi.getSyncLogs(hotelId || undefined);
          const logs = res.data.data || [];
          const relevant = logs.find(l => new Date(l.startedAt).getTime() >= triggerTime - 5000);
          if (!relevant) return;
          onUpdate(relevant);
          if (relevant.status !== "IN_PROGRESS") {
            clearInterval(pollTimer);
            onDone();
            if (relevant.status === "SUCCESS") {
              RMS.ui.toast.success(`Sync ${full ? "(all reviews)" : "(latest)"} complete — ${relevant.newReviews} new, ${relevant.updatedReviews} updated across ${relevant.pagesFetched} page${relevant.pagesFetched !== 1 ? "s" : ""}`);
            } else if (relevant.status === "PARTIAL") {
              RMS.ui.toast.info(`Sync finished with ${relevant.failedReviews} failure(s) — ${relevant.newReviews} new, ${relevant.updatedReviews} updated`);
            } else {
              RMS.ui.toast.error(relevant.errorMessage || "Booking.com sync failed");
            }
          }
        } catch {}
      }, POLL_MS);
    }
  }

  function syncProgressHtml(progress) {
    if (!progress) return `<div class="alert alert-info d-flex align-items-center gap-2 mb-3"><span class="spinner-border spinner-border-sm"></span>Sync queued…</div>`;
    return `<div class="alert alert-info d-flex align-items-center gap-2 mb-3">
      <span class="spinner-border spinner-border-sm"></span>
      Syncing — ${progress.reviewsFetched} fetched, ${progress.newReviews} new, ${progress.updatedReviews} updated (page ${progress.pagesFetched})
    </div>`;
  }

  window.RMS = window.RMS || {};
  window.RMS.bookingSync = { start: startBookingSync, progressHtml: syncProgressHtml };
})();
