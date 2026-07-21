(function () {
  if (RMS.auth.tenant.getToken()) { location.replace("/dashboard.html"); return; }

  const form = document.getElementById("login-form");
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const submitBtn = document.getElementById("login-submit");
  const submitLabel = document.getElementById("login-submit-label");

  document.getElementById("toggle-password").addEventListener("click", () => {
    const isPwd = passwordInput.type === "password";
    passwordInput.type = isPwd ? "text" : "password";
    document.querySelector("#toggle-password i").className = isPwd ? "bi bi-eye-slash" : "bi bi-eye";
  });

  function validate() {
    let ok = true;
    const emailErr = document.getElementById("email-error");
    const pwdErr = document.getElementById("password-error");
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.value.trim());
    emailErr.classList.toggle("d-none", emailValid);
    if (!emailValid) ok = false;
    const pwdValid = passwordInput.value.length > 0;
    pwdErr.classList.toggle("d-none", pwdValid);
    if (!pwdValid) ok = false;
    return ok;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!validate()) return;

    submitBtn.disabled = true;
    submitLabel.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Signing in...`;

    try {
      const res = await RMS.api.authApi.login(emailInput.value.trim(), passwordInput.value);
      const { token, user } = res.data.data;
      RMS.auth.tenant.login(token, user);
      RMS.ui.toast.success("Welcome back!", `Logged in as ${user.name}`);
      setTimeout(() => location.href = "/dashboard.html", 400);
    } catch (err) {
      const msg = (err.response && err.response.data && err.response.data.message) || "Invalid credentials";
      RMS.ui.toast.error("Login failed", msg);
      submitBtn.disabled = false;
      submitLabel.textContent = "Sign in to Dashboard";
    }
  });
})();
