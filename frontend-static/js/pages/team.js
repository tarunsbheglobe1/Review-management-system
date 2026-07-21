(function () {
  const { escapeHtml, getInitials } = RMS.format;
  const { teamsApi } = RMS.api;
  const DEFAULT_BIZ_ID = "biz_default_001";

  const ROLE_CONFIG = {
    OWNER: { label: "Owner", cls: "text-bg-warning-subtle text-warning-emphasis", icon: "bi-award" },
    MANAGER: { label: "Manager", cls: "text-bg-primary-subtle text-primary-emphasis", icon: "bi-shield" },
    STAFF: { label: "Staff", cls: "text-bg-success-subtle text-success-emphasis", icon: "bi-people" },
    VIEWER: { label: "Viewer", cls: "text-bg-secondary-subtle text-secondary-emphasis", icon: "bi-eye" },
  };

  let teams = [];
  let search = "";
  const createModal = new bootstrap.Modal(document.getElementById("team-create-modal"));

  function statsHtml() {
    const totalMembers = teams.reduce((a, t) => a + t.members.length, 0);
    return [
      ["Total Teams", teams.length], ["Total Members", totalMembers], ["Active Roles", 4], ["Pending", 0],
    ].map(([label, value]) => `<div class="col-6 col-sm-3"><div class="card h-100"><div class="card-body"><div class="fs-3 fw-bold text-primary">${value}</div><div class="small text-body-secondary">${label}</div></div></div></div>`).join("");
  }

  function memberRowHtml(teamId, member) {
    const cfg = ROLE_CONFIG[member.role] || ROLE_CONFIG.STAFF;
    const name = (member.user && member.user.name) || member.userId;
    return `
      <div class="d-flex align-items-center gap-2 p-2 rounded-3 rms-team-member-row">
        <div class="avatar-circle" style="background:linear-gradient(135deg,#94a3b8,#475569)">${getInitials(name)}</div>
        <div class="flex-grow-1 min-w-0">
          <div class="small fw-medium text-truncate">${escapeHtml(name)}</div>
          ${member.user && member.user.email ? `<div class="text-body-secondary text-truncate" style="font-size:.7rem">${escapeHtml(member.user.email)}</div>` : ""}
        </div>
        <span class="badge rounded-pill ${cfg.cls}"><i class="bi ${cfg.icon} me-1"></i>${cfg.label}</span>
        <button class="btn btn-sm btn-link text-danger rms-remove-member" data-team-id="${teamId}" data-user-id="${member.userId}"><i class="bi bi-trash"></i></button>
      </div>`;
  }

  function teamCardHtml(team) {
    return `
      <div class="col-md-6">
        <div class="card h-100">
          <div class="card-body border-bottom d-flex align-items-start justify-content-between">
            <div class="d-flex align-items-center gap-2">
              <div class="avatar-circle">${team.name.charAt(0).toUpperCase()}</div>
              <div><div class="fw-semibold small">${escapeHtml(team.name)}</div>${team.description ? `<div class="text-body-secondary small">${escapeHtml(team.description)}</div>` : ""}</div>
            </div>
            <span class="badge text-bg-secondary rounded-pill">${team.members.length} member${team.members.length !== 1 ? "s" : ""}</span>
          </div>
          <div class="card-body">
            ${team.members.length === 0 ? `<p class="text-body-secondary small text-center py-3">No members yet</p>` : team.members.map(m => memberRowHtml(team.id, m)).join("")}
          </div>
        </div>
      </div>`;
  }

  function render() {
    const filtered = teams.filter(t => t.name.toLowerCase().includes(search.toLowerCase()));
    document.getElementById("team-stats").innerHTML = statsHtml();
    const grid = document.getElementById("team-grid");
    if (filtered.length === 0) {
      grid.innerHTML = `<div class="col-12 text-center py-5">
        <i class="bi bi-people fs-1 text-primary opacity-50 d-block mb-3"></i>
        <p class="fw-semibold mb-1">No teams yet</p>
        <p class="text-body-secondary small mb-3">Create a team to start collaborating</p>
        <button class="btn btn-primary btn-sm" data-bs-toggle="modal" data-bs-target="#team-create-modal">Create your first team</button>
      </div>`;
      return;
    }
    grid.innerHTML = filtered.map(teamCardHtml).join("");
    grid.querySelectorAll(".rms-remove-member").forEach(btn => btn.addEventListener("click", async () => {
      const teamId = btn.getAttribute("data-team-id"), userId = btn.getAttribute("data-user-id");
      try {
        await teamsApi.removeMember(teamId, userId);
        RMS.ui.toast.success("Member removed");
        load();
      } catch { RMS.ui.toast.error("Failed to remove member"); }
    }));
  }

  async function load() {
    try {
      const res = await teamsApi.getAll(DEFAULT_BIZ_ID);
      teams = res.data.data || [];
      render();
    } catch {
      RMS.ui.toast.error("Failed to load teams");
    }
  }

  document.getElementById("team-search").addEventListener("input", (e) => { search = e.target.value; render(); });

  document.getElementById("team-create-submit").addEventListener("click", async () => {
    const name = document.getElementById("team-new-name").value.trim();
    if (!name) return;
    const btn = document.getElementById("team-create-submit");
    btn.disabled = true;
    document.getElementById("team-create-submit-label").textContent = "Creating…";
    try {
      await teamsApi.create({ name, description: document.getElementById("team-new-desc").value.trim(), businessId: DEFAULT_BIZ_ID });
      RMS.ui.toast.success("Team created successfully");
      createModal.hide();
      document.getElementById("team-new-name").value = "";
      document.getElementById("team-new-desc").value = "";
      load();
    } catch {
      RMS.ui.toast.error("Failed to create team");
    } finally {
      btn.disabled = false;
      document.getElementById("team-create-submit-label").textContent = "Create Team";
    }
  });

  load();
})();
