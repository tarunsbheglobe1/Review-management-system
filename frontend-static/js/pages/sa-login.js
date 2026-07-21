(function () {
  if (RMS.auth.superadmin.getToken()) { location.replace("/superadmin/dashboard.html"); return; }

  const form = document.getElementById("sa-login-form");
  const emailInput = document.getElementById("sa-email");
  const passwordInput = document.getElementById("sa-password");
  const submitBtn = document.getElementById("sa-login-submit");
  const submitLabel = document.getElementById("sa-login-submit-label");
  const errorBox = document.getElementById("sa-login-error");

  document.getElementById("sa-toggle-password").addEventListener("click", () => {
    const isPwd = passwordInput.type === "password";
    passwordInput.type = isPwd ? "text" : "password";
    document.querySelector("#sa-toggle-password i").className = isPwd ? "bi bi-eye-slash" : "bi bi-eye";
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.classList.add("d-none");
    submitBtn.disabled = true;
    submitLabel.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Authenticating…`;

    try {
      const res = await RMS.api.superAdminApi.login(emailInput.value.trim(), passwordInput.value);
      const { token, admin } = res.data.data;
      RMS.auth.superadmin.login(token, admin);
      RMS.ui.toast.success(`Welcome, ${admin.name}`);
      setTimeout(() => location.href = "/superadmin/dashboard.html", 400);
    } catch (err) {
      const msg = (err.response && err.response.data && err.response.data.error) || "Incorrect email or password. Please try again.";
      errorBox.textContent = msg;
      errorBox.classList.remove("d-none");
      submitBtn.disabled = false;
      submitLabel.textContent = "Secure Login";
    }
  });
})();
