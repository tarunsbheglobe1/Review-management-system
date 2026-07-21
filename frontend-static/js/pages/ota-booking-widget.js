(function () {
  const { bookingComApi, propertiesApi } = RMS.api;
  let hotelId = "";

  async function init() {
    try {
      const r = await propertiesApi.getAll();
      const data = r.data.data || {};
      const properties = data.properties || [];
      const sel = document.getElementById("bkw-hotel-select");
      sel.innerHTML = properties.length ? properties.map(p => `<option value="${p.id}">${p.name}</option>`).join("") : `<option value="">No properties yet</option>`;
      hotelId = data.activeId || (properties[0] && properties[0].id) || "";
      sel.value = hotelId;
      if (hotelId) load();
    } catch {}
  }

  async function load() {
    document.getElementById("bkw-loading").classList.remove("d-none");
    document.getElementById("bkw-error").classList.add("d-none");
    document.getElementById("bkw-widget").classList.add("d-none");
    try {
      const res = await bookingComApi.getIframe(hotelId);
      const { iframeUrl } = res.data.data;
      document.getElementById("bkw-url").value = iframeUrl;
      document.getElementById("bkw-iframe").src = iframeUrl;
      document.getElementById("bkw-widget").classList.remove("d-none");
    } catch (err) {
      document.getElementById("bkw-error").textContent = (err.response && err.response.data && err.response.data.error) || "Failed to load the Booking.com review widget. Make sure this hotel's Booking.com connection is configured and enabled.";
      document.getElementById("bkw-error").classList.remove("d-none");
    } finally {
      document.getElementById("bkw-loading").classList.add("d-none");
    }
  }

  document.getElementById("bkw-hotel-select").addEventListener("change", (e) => { hotelId = e.target.value; if (hotelId) load(); });
  document.getElementById("bkw-copy").addEventListener("click", () => {
    navigator.clipboard.writeText(document.getElementById("bkw-url").value);
    RMS.ui.toast.success("Iframe URL copied");
  });

  init();
})();
