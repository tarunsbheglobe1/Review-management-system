// Auth token storage + guards. Two fully independent namespaces mirroring
// the React app's authStore.ts / superAdminStore.ts + js-cookie usage:
// tenant (auth_token cookie + "eglobe-auth" localStorage) and superadmin
// (sa_token cookie + "eglobe-superadmin" localStorage). Neither namespace
// ever reads or clears the other's state.
(function () {
  function setCookie(name, value) {
    const isHttps = location.protocol === "https:";
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; SameSite=Lax${isHttps ? "; Secure" : ""}`;
  }
  function getCookie(name) {
    const match = document.cookie.match(new RegExp("(^| )" + name + "=([^;]+)"));
    return match ? decodeURIComponent(match[2]) : null;
  }
  function removeCookie(name) {
    document.cookie = `${name}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  }

  function makeNamespace({ cookieName, storageKey, loginPath }) {
    return {
      login(token, user) {
        setCookie(cookieName, token);
        localStorage.setItem(storageKey, JSON.stringify({ user, token, isAuthenticated: true }));
      },
      logout() {
        removeCookie(cookieName);
        localStorage.removeItem(storageKey);
      },
      getToken() {
        return getCookie(cookieName);
      },
      getUser() {
        try {
          const raw = localStorage.getItem(storageKey);
          return raw ? JSON.parse(raw).user : null;
        } catch {
          return null;
        }
      },
      // Call at the top of every protected page. No expiry/role validation —
      // presence of the cookie is the only guard, matching the current app.
      guard() {
        const token = getCookie(cookieName);
        if (!token) {
          localStorage.removeItem(storageKey);
          location.replace(loginPath);
          return false;
        }
        return true;
      },
      redirectToLogin() {
        this.logout();
        location.href = loginPath;
      },
    };
  }

  window.RMS = window.RMS || {};
  window.RMS.auth = {
    tenant: makeNamespace({
      cookieName: "auth_token",
      storageKey: "eglobe-auth",
      loginPath: "/login.html",
    }),
    superadmin: makeNamespace({
      cookieName: "sa_token",
      storageKey: "eglobe-superadmin",
      loginPath: "/superadmin/login.html",
    }),
  };
})();
