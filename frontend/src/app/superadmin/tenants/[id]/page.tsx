"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  ArrowLeft, Building2, Users, Settings, FileText, Code2,
  Sliders, LogIn, Pause, Play, RefreshCw, Loader2, Save,
  CheckCircle2, Clock, XCircle, AlertTriangle, Key,
  Plus, Pencil, KeyRound, UserX, X, Trash2, Copy, Check,
} from "lucide-react";
import { superAdminApi } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { withBasePath } from "@/lib/utils";
import { toast } from "sonner";
import Cookies from "js-cookie";
import { PlaceSearch } from "@/components/superadmin/PlaceSearch";

type Tab = "overview" | "modules" | "limits" | "users" | "properties" | "audit";

const EMPTY_PROPERTY = {
  name: "", propertyType: "hotel", starRating: "", address: "",
  city: "", state: "", country: "", phone: "", email: "", website: "",
  description: "", managerName: "", managerTitle: "", aiInstructions: "",
};

const ROLES = ["OWNER", "MANAGER", "STAFF", "VIEWER"] as const;

function PlaceIdModal({ currentPlaceId, onSave, onClose, saving }: { currentPlaceId: string; onSave: (placeId: string) => void; onClose: () => void; saving: boolean }) {
  const [manualId, setManualId] = useState(currentPlaceId);
  return (
    <Modal title="Change Google Place ID" onClose={onClose}>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Search for the property on Google to reselect its listing, or paste a Place ID directly. This controls which Google listing reviews sync from.
      </p>
      <div>
        <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Search on Google</label>
        <PlaceSearch autoFocus onSelect={d => d.placeId && onSave(d.placeId)} />
      </div>
      <div className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500">
        <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" /> or paste Place ID manually <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
      </div>
      <div className="flex items-center gap-2">
        <input
          value={manualId}
          onChange={e => setManualId(e.target.value)}
          placeholder="ChIJ..."
          className="flex-1 px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-violet-500/40"
        />
        <button
          onClick={() => manualId.trim() && onSave(manualId.trim())}
          disabled={saving || !manualId.trim() || manualId.trim() === currentPlaceId}
          className="shrink-0 flex items-center gap-2 px-4 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-40"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save
        </button>
      </div>
    </Modal>
  );
}

function PasswordRevealModal({ title, password, onClose }: { title: string; password: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      toast.success("Copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Copy failed — select the text manually");
    }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm text-slate-600 dark:text-slate-300">Share this password with the user. It won&apos;t be shown again.</p>
      <div className="flex items-center gap-2">
        <input
          readOnly
          value={password}
          onFocus={e => e.target.select()}
          className="flex-1 px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-violet-500/40"
        />
        <button
          onClick={copy}
          className="shrink-0 flex items-center gap-2 px-4 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-sm font-semibold transition"
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <button onClick={onClose} className="w-full py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">
        Done
      </button>
    </Modal>
  );
}

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className={`bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl w-full ${wide ? "max-w-2xl max-h-[85vh] overflow-y-auto" : "max-w-md"} shadow-2xl`} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-700">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700 transition">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 space-y-4">{children}</div>
      </div>
    </div>
  );
}

const STATUS_COLOR: Record<string, string> = {
  active:    "text-green-700 bg-green-100 border-green-300 dark:text-green-400 dark:bg-green-900/30 dark:border-green-700/50",
  trial:     "text-amber-700 bg-amber-100 border-amber-300 dark:text-amber-400 dark:bg-amber-900/30 dark:border-amber-700/50",
  suspended: "text-red-700 bg-red-100 border-red-300 dark:text-red-400 dark:bg-red-900/30 dark:border-red-700/50",
  expired:   "text-orange-700 bg-orange-100 border-orange-300 dark:text-orange-400 dark:bg-orange-900/30 dark:border-orange-700/50",
};

export default function TenantDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router  = useRouter();
  const qc      = useQueryClient();
  const { login: storeLogin } = useAuthStore();
  const [tab, setTab]         = useState<Tab>("overview");
  const [limitsEdit, setLimitsEdit] = useState<Record<string, number>>({});
  const [saving, setSaving]   = useState(false);

  const [showAddUser, setShowAddUser] = useState(false);
  const [newUser, setNewUser] = useState({ name: "", email: "", password: "", role: "STAFF" });
  const [editUserTarget, setEditUserTarget] = useState<any>(null);
  const [editUserForm, setEditUserForm] = useState({ name: "", email: "", role: "STAFF" });
  const [removeUserTarget, setRemoveUserTarget] = useState<any>(null);
  const [pwReveal, setPwReveal] = useState<{ title: string; password: string } | null>(null);
  const [showPlaceIdModal, setShowPlaceIdModal] = useState(false);

  const [showAddProperty, setShowAddProperty] = useState(false);
  const [newProperty, setNewProperty] = useState({ ...EMPTY_PROPERTY });
  const [editPropertyTarget, setEditPropertyTarget] = useState<any>(null);
  const [editPropertyForm, setEditPropertyForm] = useState({ ...EMPTY_PROPERTY });
  const [removePropertyTarget, setRemovePropertyTarget] = useState<any>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["sa-tenant", id],
    queryFn: async () => (await superAdminApi.getTenant(id)).data.data,
  });
  const { data: users } = useQuery({
    queryKey: ["sa-tenant-users", id],
    queryFn: async () => (await superAdminApi.getTenantUsers(id)).data.data,
    enabled: tab === "users",
  });
  const { data: propertiesData } = useQuery({
    queryKey: ["sa-tenant-properties", id],
    queryFn: async () => (await superAdminApi.getTenantProperties(id)).data.data,
    enabled: tab === "properties",
  });
  const { data: audit } = useQuery({
    queryKey: ["sa-tenant-audit", id],
    queryFn: async () => (await superAdminApi.getTenantAudit(id)).data.data,
    enabled: tab === "audit",
  });

  const suspendMutation = useMutation({
    mutationFn: () => superAdminApi.suspendTenant(id, "Suspended by admin"),
    onSuccess: () => { toast.success("Tenant suspended"); qc.invalidateQueries({ queryKey: ["sa-tenant", id] }); },
  });
  const activateMutation = useMutation({
    mutationFn: () => superAdminApi.activateTenant(id),
    onSuccess: () => { toast.success("Tenant activated"); qc.invalidateQueries({ queryKey: ["sa-tenant", id] }); },
  });
  const modulesMutation = useMutation({
    mutationFn: (modules: any[]) => superAdminApi.updateModules(id, modules),
    onSuccess: () => { toast.success("Modules updated"); qc.invalidateQueries({ queryKey: ["sa-tenant", id] }); },
  });
  const placeIdMutation = useMutation({
    mutationFn: (placeId: string) => superAdminApi.updateTenant(id, { placeId }),
    onSuccess: () => {
      toast.success("Google Place ID updated");
      setShowPlaceIdModal(false);
      qc.invalidateQueries({ queryKey: ["sa-tenant", id] });
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to update Place ID"),
  });

  const invalidateUsers = () => qc.invalidateQueries({ queryKey: ["sa-tenant-users", id] });

  const addUserMutation = useMutation({
    mutationFn: () => superAdminApi.createTenantUser(id, newUser),
    onSuccess: (res) => {
      const gen = res.data.data?.generatedPassword;
      if (gen) setPwReveal({ title: "User Created", password: gen });
      else toast.success("User created");
      setShowAddUser(false);
      setNewUser({ name: "", email: "", password: "", role: "STAFF" });
      invalidateUsers();
      qc.invalidateQueries({ queryKey: ["sa-tenant", id] });
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to create user"),
  });

  const editUserMutation = useMutation({
    mutationFn: () => superAdminApi.updateTenantUser(id, editUserTarget.id, editUserForm),
    onSuccess: () => { toast.success("User updated"); setEditUserTarget(null); invalidateUsers(); },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to update user"),
  });

  const resetUserPwMutation = useMutation({
    mutationFn: (userId: string) => superAdminApi.resetTenantUserPassword(id, userId),
    onSuccess: (res) => {
      const newPass = res.data.data?.newPassword;
      if (newPass) setPwReveal({ title: "Password Reset", password: newPass });
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to reset password"),
  });

  const removeUserMutation = useMutation({
    mutationFn: () => superAdminApi.deleteTenantUser(id, removeUserTarget.id),
    onSuccess: () => {
      toast.success("User deactivated");
      setRemoveUserTarget(null);
      invalidateUsers();
      qc.invalidateQueries({ queryKey: ["sa-tenant", id] });
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to deactivate user"),
  });

  const openEditUser = (u: any) => { setEditUserTarget(u); setEditUserForm({ name: u.name, email: u.email, role: u.role }); };

  const invalidateProperties = () => qc.invalidateQueries({ queryKey: ["sa-tenant-properties", id] });

  const addPropertyMutation = useMutation({
    mutationFn: () => superAdminApi.createTenantProperty(id, newProperty),
    onSuccess: () => {
      toast.success("Property created");
      setShowAddProperty(false);
      setNewProperty({ ...EMPTY_PROPERTY });
      invalidateProperties();
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to create property"),
  });

  const editPropertyMutation = useMutation({
    mutationFn: () => superAdminApi.updateTenantProperty(id, editPropertyTarget.id, editPropertyForm),
    onSuccess: () => { toast.success("Property updated"); setEditPropertyTarget(null); invalidateProperties(); },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to update property"),
  });

  const removePropertyMutation = useMutation({
    mutationFn: () => superAdminApi.deleteTenantProperty(id, removePropertyTarget.id),
    onSuccess: () => { toast.success("Property deleted"); setRemovePropertyTarget(null); invalidateProperties(); },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to delete property"),
  });

  const openEditProperty = (p: any) => {
    setEditPropertyTarget(p);
    setEditPropertyForm({
      name: p.name, propertyType: p.propertyType, starRating: p.starRating,
      address: p.address, city: p.city, state: p.state, country: p.country,
      phone: p.phone, email: p.email, website: p.website, description: p.description,
      managerName: p.managerName, managerTitle: p.managerTitle, aiInstructions: p.aiInstructions,
    });
  };

  const tenant = data?.business;
  const modules = data?.modules ?? [];

  const handleImpersonate = async () => {
    try {
      const res = await superAdminApi.impersonate(id);
      const { token, user } = res.data.data;
      Cookies.set("auth_token", token, { expires: 1, sameSite: "lax" });
      storeLogin(token, user);
      toast.success(`Impersonating ${user.name}`);
      window.open(withBasePath("/dashboard"), "_blank");
    } catch { toast.error("Failed to impersonate"); }
  };

  const handleSaveLimits = async () => {
    setSaving(true);
    try {
      await superAdminApi.updateLimits(id, limitsEdit);
      toast.success("Limits saved");
      qc.invalidateQueries({ queryKey: ["sa-tenant", id] });
      setLimitsEdit({});
    } catch { toast.error("Failed to save limits"); }
    finally { setSaving(false); }
  };

  const handleResetPassword = async () => {
    try {
      const res = await superAdminApi.resetPassword(id);
      const newPass = res.data.data?.newPassword;
      if (newPass) setPwReveal({ title: "Password Reset", password: newPass });
    } catch { toast.error("Failed to reset password"); }
  };

  const toggleModule = (module: string, current: boolean) => {
    const updated = modules.map((m: any) =>
      m.module === module ? { module: m.module, isEnabled: !current } : { module: m.module, isEnabled: m.isEnabled }
    );
    modulesMutation.mutate(updated);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-6 h-6 text-violet-400 animate-spin" />
      </div>
    );
  }
  if (!tenant) return <div className="text-slate-500 dark:text-slate-400 text-center py-24">Tenant not found</div>;

  const limits = {
    maxHotels: tenant.maxHotels, maxUsers: tenant.maxUsers, maxRooms: tenant.maxRooms,
    maxBookings: tenant.maxBookings, storageLimit: tenant.storageLimit,
    apiCallsLimit: tenant.apiCallsLimit, smsCredits: tenant.smsCredits,
    emailLimit: tenant.emailLimit, whatsappCredits: tenant.whatsappCredits,
    maxAiTokens: tenant.maxAiTokens,
  };

  const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
    { id: "overview",   label: "Overview",   icon: Building2 },
    { id: "modules",    label: "Modules",    icon: Sliders   },
    { id: "limits",     label: "Limits",     icon: Settings  },
    { id: "users",      label: "Users",      icon: Users     },
    { id: "properties", label: "Properties", icon: Building2 },
    { id: "audit",      label: "Audit Log",  icon: FileText  },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <Link href="/superadmin/tenants" className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{tenant.name}</h1>
              <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold uppercase ${STATUS_COLOR[tenant.status] ?? "text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-700 border-slate-300 dark:border-slate-600"}`}>
                {tenant.status}
              </span>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{tenant.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleImpersonate} className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-400 dark:hover:border-slate-500 transition">
            <LogIn className="w-3.5 h-3.5" /> Login As
          </button>
          <button onClick={handleResetPassword} className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-400 dark:hover:border-slate-500 transition">
            <Key className="w-3.5 h-3.5" /> Reset PW
          </button>
          {tenant.status === "suspended" ? (
            <button onClick={() => activateMutation.mutate()} disabled={activateMutation.isPending}
              className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl bg-green-600 hover:bg-green-700 text-white transition disabled:opacity-50">
              <Play className="w-3.5 h-3.5" /> Activate
            </button>
          ) : (
            <button onClick={() => suspendMutation.mutate()} disabled={suspendMutation.isPending}
              className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl bg-amber-600 hover:bg-amber-700 text-white transition disabled:opacity-50">
              <Pause className="w-3.5 h-3.5" /> Suspend
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-white/50 dark:bg-slate-800/50 p-1 rounded-xl border border-slate-100 dark:border-slate-700 w-fit">
        {TABS.map(t => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2 text-sm rounded-lg font-medium transition-all ${
                tab === t.id ? "bg-slate-100 dark:bg-slate-700 text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}>
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* Overview */}
      {tab === "overview" && (
        <div className="grid grid-cols-2 gap-5">
          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">Business Details</h3>
            {[
              ["Phone", tenant.phone], ["Website", tenant.website], ["Address", tenant.address],
              ["City", tenant.city], ["State", tenant.state], ["Country", tenant.country],
              ["GST Number", tenant.gstNumber], ["Timezone", tenant.timezone],
              ["Currency", tenant.currency], ["Language", tenant.language],
            ].filter(([, v]) => v).map(([label, val]) => (
              <div key={label} className="flex justify-between text-sm">
                <span className="text-slate-400 dark:text-slate-500">{label}</span>
                <span className="text-slate-700 dark:text-slate-200">{val}</span>
              </div>
            ))}
            <div className="flex justify-between items-center text-sm pt-1 border-t border-slate-100 dark:border-slate-700">
              <span className="text-slate-400 dark:text-slate-500">Google Place ID</span>
              <div className="flex items-center gap-2">
                <span className="text-slate-700 dark:text-slate-200 font-mono text-xs">{tenant.placeId || "Not set"}</span>
                <button
                  onClick={() => setShowPlaceIdModal(true)}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-900/20 transition"
                >
                  <Pencil className="w-3 h-3" /> {tenant.placeId ? "Change" : "Set"}
                </button>
              </div>
            </div>
          </div>
          <div className="space-y-5">
            <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">Subscription</h3>
              {[
                ["Plan", tenant.plan ?? "—"],
                ["Trial Ends", tenant.trialEndsAt ? new Date(tenant.trialEndsAt).toLocaleDateString() : "—"],
                ["Expires", tenant.expiresAt ? new Date(tenant.expiresAt).toLocaleDateString() : "—"],
                ["Suspended At", tenant.suspendedAt ? new Date(tenant.suspendedAt).toLocaleDateString() : "—"],
                ["Suspend Reason", tenant.suspendReason ?? "—"],
              ].map(([label, val]) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-slate-400 dark:text-slate-500">{label}</span>
                  <span className="text-slate-700 dark:text-slate-200">{val}</span>
                </div>
              ))}
            </div>
            <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">Timestamps</h3>
              {[
                ["Created", new Date(tenant.createdAt).toLocaleString()],
                ["Updated", new Date(tenant.updatedAt).toLocaleString()],
              ].map(([label, val]) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-slate-400 dark:text-slate-500">{label}</span>
                  <span className="text-slate-700 dark:text-slate-200">{val}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modules */}
      {tab === "modules" && (
        <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl p-6">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">Feature Modules</h3>
          <div className="grid grid-cols-2 gap-3">
            {modules.map((m: any) => (
              <div key={m.module} className={`flex items-center justify-between p-4 rounded-xl border transition-all ${
                m.isEnabled ? "border-violet-500/50 bg-violet-900/10" : "border-slate-300 dark:border-slate-600 bg-slate-100/30 dark:bg-slate-700/30"
              }`}>
                <div>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200 capitalize">{m.module.replace(/_/g, " ")}</p>
                </div>
                <button onClick={() => toggleModule(m.module, m.isEnabled)} disabled={modulesMutation.isPending}
                  className={`relative w-10 h-5 rounded-full transition-colors ${m.isEnabled ? "bg-violet-600" : "bg-slate-300 dark:bg-slate-600"}`}>
                  <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${m.isEnabled ? "translate-x-5" : "translate-x-0.5"}`} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Limits */}
      {tab === "limits" && (
        <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Resource Limits</h3>
            {Object.keys(limitsEdit).length > 0 && (
              <button onClick={handleSaveLimits} disabled={saving}
                className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-violet-600 hover:bg-violet-700 text-white rounded-xl transition disabled:opacity-50">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save Limits
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            {(Object.entries(limits) as [string, number | null][]).map(([key, val]) => (
              <div key={key}>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5 capitalize">{key.replace(/([A-Z])/g, " $1")}</label>
                <input type="number" min={0}
                  value={limitsEdit[key] ?? val ?? 0}
                  onChange={e => setLimitsEdit(l => ({ ...l, [key]: Number(e.target.value) }))}
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Users */}
      {tab === "users" && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button onClick={() => setShowAddUser(true)}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-violet-600 hover:bg-violet-700 text-white rounded-xl transition shadow">
              <Plus className="w-4 h-4" /> Add User
            </button>
          </div>
          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-700">
                  <th className="text-left px-5 py-3 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">User</th>
                  <th className="text-left px-4 py-3 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">Role</th>
                  <th className="text-left px-4 py-3 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">Status</th>
                  <th className="text-left px-4 py-3 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">Last Login</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
                {(users?.users ?? []).map((u: any) => (
                  <tr key={u.id} className="hover:bg-slate-100 dark:hover:bg-slate-700/20">
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900 dark:text-white">{u.name}</p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300 capitalize">{u.role}</td>
                    <td className="px-4 py-3">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${
                        u.isActive ? "text-green-700 bg-green-100 border-green-300 dark:text-green-400 dark:bg-green-900/30 dark:border-green-700/50" : "text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-700 border-slate-300 dark:border-slate-600"
                      }`}>{u.isActive ? "Active" : "Inactive"}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "Never"}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openEditUser(u)} title="Edit"
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => resetUserPwMutation.mutate(u.id)} disabled={resetUserPwMutation.isPending} title="Reset Password"
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-amber-400 transition disabled:opacity-30">
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        {u.isActive && u.id !== tenant.ownerId && (
                          <button onClick={() => setRemoveUserTarget(u)} title="Deactivate"
                            className="p-1.5 rounded-lg hover:bg-red-900/30 text-slate-500 dark:text-slate-400 hover:text-red-400 transition">
                            <UserX className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {(users?.users ?? []).length === 0 && (
                  <tr><td colSpan={5} className="text-center py-10 text-slate-400 dark:text-slate-500">No users yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add User Modal */}
      {showAddUser && (
        <Modal title="Add User" onClose={() => setShowAddUser(false)}>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Full Name *</label>
            <input className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40"
              value={newUser.name} onChange={e => setNewUser(f => ({ ...f, name: e.target.value }))} placeholder="Jane Doe" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Email *</label>
            <input type="email" className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40"
              value={newUser.email} onChange={e => setNewUser(f => ({ ...f, email: e.target.value }))} placeholder="jane@hotel.com" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Role</label>
            <select className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40"
              value={newUser.role} onChange={e => setNewUser(f => ({ ...f, role: e.target.value }))}>
              {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Password</label>
            <input type="password" className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40"
              value={newUser.password} onChange={e => setNewUser(f => ({ ...f, password: e.target.value }))} placeholder="Leave blank to auto-generate" />
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={() => addUserMutation.mutate()}
              disabled={addUserMutation.isPending || !newUser.name.trim() || !newUser.email.trim()}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-40">
              {addUserMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              {addUserMutation.isPending ? "Creating…" : "Create User"}
            </button>
            <button onClick={() => setShowAddUser(false)} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">Cancel</button>
          </div>
        </Modal>
      )}

      {/* Edit User Modal */}
      {editUserTarget && (
        <Modal title="Edit User" onClose={() => setEditUserTarget(null)}>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Full Name</label>
            <input className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40"
              value={editUserForm.name} onChange={e => setEditUserForm(f => ({ ...f, name: e.target.value }))} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Email</label>
            <input type="email" className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40"
              value={editUserForm.email} onChange={e => setEditUserForm(f => ({ ...f, email: e.target.value }))} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Role</label>
            <select className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40"
              value={editUserForm.role} onChange={e => setEditUserForm(f => ({ ...f, role: e.target.value }))}>
              {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={() => editUserMutation.mutate()} disabled={editUserMutation.isPending}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-40">
              {editUserMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Changes
            </button>
            <button onClick={() => setEditUserTarget(null)} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">Cancel</button>
          </div>
        </Modal>
      )}

      {/* Deactivate User Confirm */}
      {removeUserTarget && (
        <Modal title="Deactivate User" onClose={() => setRemoveUserTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">Deactivate <span className="text-slate-900 dark:text-white font-semibold">{removeUserTarget.name}</span> ({removeUserTarget.email})? They will lose access immediately but can be reactivated later.</p>
          <div className="flex gap-3 pt-2">
            <button onClick={() => removeUserMutation.mutate()} disabled={removeUserMutation.isPending}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-40">
              {removeUserMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserX className="w-4 h-4" />}
              {removeUserMutation.isPending ? "Deactivating…" : "Deactivate"}
            </button>
            <button onClick={() => setRemoveUserTarget(null)} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">Cancel</button>
          </div>
        </Modal>
      )}

      {/* Properties */}
      {tab === "properties" && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button onClick={() => setShowAddProperty(true)}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-violet-600 hover:bg-violet-700 text-white rounded-xl transition shadow">
              <Plus className="w-4 h-4" /> Add Property
            </button>
          </div>
          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-700">
                  <th className="text-left px-5 py-3 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">Property</th>
                  <th className="text-left px-4 py-3 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">Type</th>
                  <th className="text-left px-4 py-3 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">Location</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
                {(propertiesData?.properties ?? []).map((p: any) => (
                  <tr key={p.id} className="hover:bg-slate-100 dark:hover:bg-slate-700/20">
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900 dark:text-white">{p.name}</p>
                      {p.id === propertiesData?.activeId && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-900/40 text-violet-600 dark:text-violet-400 font-semibold uppercase">Active</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300 capitalize">{p.propertyType?.replace(/_/g, " ")}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{[p.city, p.country].filter(Boolean).join(", ") || "—"}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openEditProperty(p)} title="Edit"
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => setRemovePropertyTarget(p)} title="Delete"
                          className="p-1.5 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/30 text-slate-500 dark:text-slate-400 hover:text-red-500 transition">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {(propertiesData?.properties ?? []).length === 0 && (
                  <tr><td colSpan={4} className="text-center py-10 text-slate-400 dark:text-slate-500">No properties yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Property Modal */}
      {(showAddProperty || editPropertyTarget) && (
        <Modal
          title={editPropertyTarget ? "Edit Property" : "Add Property"}
          wide
          onClose={() => { setShowAddProperty(false); setEditPropertyTarget(null); }}
        >
          {(() => {
            const form = editPropertyTarget ? editPropertyForm : newProperty;
            const setForm = editPropertyTarget ? setEditPropertyForm : setNewProperty;
            const fieldCls = "w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-lg text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40";
            const labelCls = "block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1";
            return (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className={labelCls}>Property Name *</label>
                    <input className={fieldCls} value={form.name} onChange={e => setForm((f: any) => ({ ...f, name: e.target.value }))} placeholder="Grand Palace Hotel" />
                  </div>
                  <div>
                    <label className={labelCls}>Property Type</label>
                    <select className={fieldCls} value={form.propertyType} onChange={e => setForm((f: any) => ({ ...f, propertyType: e.target.value }))}>
                      {["hotel", "resort", "boutique_hotel", "serviced_apartment", "guesthouse", "hostel", "villa", "restaurant", "cafe", "spa", "other"].map(t => (
                        <option key={t} value={t}>{t.replace(/_/g, " ")}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Star Rating</label>
                    <select className={fieldCls} value={form.starRating} onChange={e => setForm((f: any) => ({ ...f, starRating: e.target.value }))}>
                      <option value="">Not specified</option>
                      {[1, 2, 3, 4, 5].map(n => <option key={n} value={String(n)}>{n} Star</option>)}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className={labelCls}>Address</label>
                    <input className={fieldCls} value={form.address} onChange={e => setForm((f: any) => ({ ...f, address: e.target.value }))} placeholder="123 Main Street" />
                  </div>
                  <div>
                    <label className={labelCls}>City</label>
                    <input className={fieldCls} value={form.city} onChange={e => setForm((f: any) => ({ ...f, city: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>State</label>
                    <input className={fieldCls} value={form.state} onChange={e => setForm((f: any) => ({ ...f, state: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Country</label>
                    <input className={fieldCls} value={form.country} onChange={e => setForm((f: any) => ({ ...f, country: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Phone</label>
                    <input className={fieldCls} value={form.phone} onChange={e => setForm((f: any) => ({ ...f, phone: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Email</label>
                    <input className={fieldCls} value={form.email} onChange={e => setForm((f: any) => ({ ...f, email: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Website</label>
                    <input className={fieldCls} value={form.website} onChange={e => setForm((f: any) => ({ ...f, website: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Manager Name</label>
                    <input className={fieldCls} value={form.managerName} onChange={e => setForm((f: any) => ({ ...f, managerName: e.target.value }))} />
                  </div>
                  <div className="col-span-2">
                    <label className={labelCls}>Manager Title</label>
                    <input className={fieldCls} value={form.managerTitle} onChange={e => setForm((f: any) => ({ ...f, managerTitle: e.target.value }))} placeholder="General Manager" />
                  </div>
                  <div className="col-span-2">
                    <label className={labelCls}>Description</label>
                    <textarea className={fieldCls} rows={2} value={form.description} onChange={e => setForm((f: any) => ({ ...f, description: e.target.value }))} />
                  </div>
                  <div className="col-span-2">
                    <label className={labelCls}>Custom AI Instructions</label>
                    <textarea className={fieldCls} rows={2} value={form.aiInstructions} onChange={e => setForm((f: any) => ({ ...f, aiInstructions: e.target.value }))} placeholder="e.g. Always mention our rooftop pool." />
                  </div>
                </div>
                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => editPropertyTarget ? editPropertyMutation.mutate() : addPropertyMutation.mutate()}
                    disabled={!form.name.trim() || addPropertyMutation.isPending || editPropertyMutation.isPending}
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-40"
                  >
                    {(addPropertyMutation.isPending || editPropertyMutation.isPending)
                      ? <Loader2 className="w-4 h-4 animate-spin" />
                      : <Save className="w-4 h-4" />}
                    {editPropertyTarget ? "Save Changes" : "Create Property"}
                  </button>
                  <button onClick={() => { setShowAddProperty(false); setEditPropertyTarget(null); }}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">
                    Cancel
                  </button>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {pwReveal && (
        <PasswordRevealModal title={pwReveal.title} password={pwReveal.password} onClose={() => setPwReveal(null)} />
      )}

      {showPlaceIdModal && (
        <PlaceIdModal
          currentPlaceId={tenant.placeId || ""}
          saving={placeIdMutation.isPending}
          onSave={(placeId) => placeIdMutation.mutate(placeId)}
          onClose={() => setShowPlaceIdModal(false)}
        />
      )}

      {/* Delete Property Confirm */}
      {removePropertyTarget && (
        <Modal title="Delete Property" onClose={() => setRemovePropertyTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">Delete <span className="text-slate-900 dark:text-white font-semibold">{removePropertyTarget.name}</span>? This cannot be undone.</p>
          <div className="flex gap-3 pt-2">
            <button onClick={() => removePropertyMutation.mutate()} disabled={removePropertyMutation.isPending}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-40">
              {removePropertyMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              {removePropertyMutation.isPending ? "Deleting…" : "Delete"}
            </button>
            <button onClick={() => setRemovePropertyTarget(null)} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">Cancel</button>
          </div>
        </Modal>
      )}

      {/* Audit */}
      {tab === "audit" && (
        <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-700">
                <th className="text-left px-5 py-3 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">Action</th>
                <th className="text-left px-4 py-3 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">Entity</th>
                <th className="text-left px-4 py-3 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">By</th>
                <th className="text-left px-4 py-3 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
              {(audit?.logs ?? []).map((log: any) => (
                <tr key={log.id} className="hover:bg-slate-100 dark:hover:bg-slate-700/20">
                  <td className="px-5 py-3 font-mono text-xs text-violet-400">{log.action}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300 capitalize">{log.entityType}</td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{log.user?.name ?? log.superAdmin?.name ?? "System"}</td>
                  <td className="px-4 py-3 text-slate-400 dark:text-slate-500 text-xs">{new Date(log.createdAt).toLocaleString()}</td>
                </tr>
              ))}
              {(audit?.logs ?? []).length === 0 && (
                <tr><td colSpan={4} className="text-center py-8 text-slate-400 dark:text-slate-500">No audit logs</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
