// Same-origin API: the ASP.NET Core backend serves these static files and
// /api/* from one process/port, so a relative URL works unmodified from
// localhost, a LAN IP, or any other port — no CORS needed.
window.RMS_CONFIG = {
  API_URL: `${location.origin}/api`,
};
