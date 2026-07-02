"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  ArrowLeft, Building2, Users, Settings, FileText, Code2,
  Sliders, LogIn, Pause, Play, RefreshCw, Loader2, Save,
  CheckCircle2, Clock, XCircle, AlertTriangle, Key,
} from "lucide-react";
import { superAdminApi } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { toast } from "sonner";
import Cookies from "js-cookie";

type Tab = "overview" | "modules" | "limits" | "users" | "audit";

const STATUS_COLOR: Record<string, string> = {
  active:    "text-green-400 bg-green-900/30 border-green-700/50",
  trial:     "text-amber-400 bg-amber-900/30 border-amber-700/50",
  suspended: "text-red-400 bg-red-900/30 border-red-700/50",
  expired:   "text-orange-400 bg-orange-900/30 border-orange-700/50",
};

export default function TenantDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router  = useRouter();
  const qc      = useQueryClient();
  const { login: storeLogin } = useAuthStore();
  const [tab, setTab]         = useState<Tab>("overview");
  const [limitsEdit, setLimitsEdit] = useState<Record<string, number>>({});
  const [saving, setSaving]   = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["sa-tenant", id],
    queryFn: async () => (await superAdminApi.getTenant(id)).data.data,
  });
  const { data: users } = useQuery({
    queryKey: ["sa-tenant-users", id],
    queryFn: async () => (await superAdminApi.getTenantUsers(id)).data.data,
    enabled: tab === "users",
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

  const tenant = data?.business;
  const modules = data?.modules ?? [];

  const handleImpersonate = async () => {
    try {
      const res = await superAdminApi.impersonate(id);
      const { token, user } = res.data.data;
      Cookies.set("auth_token", token, { expires: 1, sameSite: "lax" });
      storeLogin(token, user);
      toast.success(`Impersonating ${user.name}`);
      window.open("/dashboard", "_blank");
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
      toast.success(`New password: ${newPass}`, { duration: 10000 });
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
  if (!tenant) return <div className="text-slate-400 text-center py-24">Tenant not found</div>;

  const limits = {
    maxHotels: tenant.maxHotels, maxUsers: tenant.maxUsers, maxRooms: tenant.maxRooms,
    maxBookings: tenant.maxBookings, storageLimit: tenant.storageLimit,
    apiCallsLimit: tenant.apiCallsLimit, smsCredits: tenant.smsCredits,
    emailLimit: tenant.emailLimit, whatsappCredits: tenant.whatsappCredits,
    maxAiTokens: tenant.maxAiTokens,
  };

  const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
    { id: "overview", label: "Overview",  icon: Building2 },
    { id: "modules",  label: "Modules",   icon: Sliders   },
    { id: "limits",   label: "Limits",    icon: Settings  },
    { id: "users",    label: "Users",     icon: Users     },
    { id: "audit",    label: "Audit Log", icon: FileText  },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <Link href="/superadmin/tenants" className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-400 hover:text-white transition">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-white">{tenant.name}</h1>
              <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold uppercase ${STATUS_COLOR[tenant.status] ?? "text-slate-400 bg-slate-700 border-slate-600"}`}>
                {tenant.status}
              </span>
            </div>
            <p className="text-sm text-slate-400 mt-0.5">{tenant.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleImpersonate} className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 transition">
            <LogIn className="w-3.5 h-3.5" /> Login As
          </button>
          <button onClick={handleResetPassword} className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 transition">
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
      <div className="flex gap-1 bg-slate-800/50 p-1 rounded-xl border border-slate-700 w-fit">
        {TABS.map(t => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2 text-sm rounded-lg font-medium transition-all ${
                tab === t.id ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"
              }`}>
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* Overview */}
      {tab === "overview" && (
        <div className="grid grid-cols-2 gap-5">
          <div className="bg-slate-800 border border-slate-700 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white mb-3">Business Details</h3>
            {[
              ["Phone", tenant.phone], ["Website", tenant.website], ["Address", tenant.address],
              ["City", tenant.city], ["State", tenant.state], ["Country", tenant.country],
              ["GST Number", tenant.gstNumber], ["Timezone", tenant.timezone],
              ["Currency", tenant.currency], ["Language", tenant.language],
            ].filter(([, v]) => v).map(([label, val]) => (
              <div key={label} className="flex justify-between text-sm">
                <span className="text-slate-500">{label}</span>
                <span className="text-slate-200">{val}</span>
              </div>
            ))}
          </div>
          <div className="space-y-5">
            <div className="bg-slate-800 border border-slate-700 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white mb-3">Subscription</h3>
              {[
                ["Plan", tenant.plan ?? "—"],
                ["Trial Ends", tenant.trialEndsAt ? new Date(tenant.trialEndsAt).toLocaleDateString() : "—"],
                ["Expires", tenant.expiresAt ? new Date(tenant.expiresAt).toLocaleDateString() : "—"],
                ["Suspended At", tenant.suspendedAt ? new Date(tenant.suspendedAt).toLocaleDateString() : "—"],
                ["Suspend Reason", tenant.suspendReason ?? "—"],
              ].map(([label, val]) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-slate-500">{label}</span>
                  <span className="text-slate-200">{val}</span>
                </div>
              ))}
            </div>
            <div className="bg-slate-800 border border-slate-700 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white mb-3">Timestamps</h3>
              {[
                ["Created", new Date(tenant.createdAt).toLocaleString()],
                ["Updated", new Date(tenant.updatedAt).toLocaleString()],
              ].map(([label, val]) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-slate-500">{label}</span>
                  <span className="text-slate-200">{val}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modules */}
      {tab === "modules" && (
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6">
          <h3 className="text-sm font-semibold text-white mb-4">Feature Modules</h3>
          <div className="grid grid-cols-2 gap-3">
            {modules.map((m: any) => (
              <div key={m.module} className={`flex items-center justify-between p-4 rounded-xl border transition-all ${
                m.isEnabled ? "border-violet-500/50 bg-violet-900/10" : "border-slate-600 bg-slate-700/30"
              }`}>
                <div>
                  <p className="text-sm font-medium text-slate-200 capitalize">{m.module.replace(/_/g, " ")}</p>
                </div>
                <button onClick={() => toggleModule(m.module, m.isEnabled)} disabled={modulesMutation.isPending}
                  className={`relative w-10 h-5 rounded-full transition-colors ${m.isEnabled ? "bg-violet-600" : "bg-slate-600"}`}>
                  <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${m.isEnabled ? "translate-x-5" : "translate-x-0.5"}`} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Limits */}
      {tab === "limits" && (
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white">Resource Limits</h3>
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
                <label className="block text-xs text-slate-400 mb-1.5 capitalize">{key.replace(/([A-Z])/g, " $1")}</label>
                <input type="number" min={0}
                  value={limitsEdit[key] ?? val ?? 0}
                  onChange={e => setLimitsEdit(l => ({ ...l, [key]: Number(e.target.value) }))}
                  className="w-full px-4 py-2.5 bg-slate-900 border border-slate-600 rounded-xl text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Users */}
      {tab === "users" && (
        <div className="bg-slate-800 border border-slate-700 rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700">
                <th className="text-left px-5 py-3 text-xs text-slate-400 uppercase tracking-wider">User</th>
                <th className="text-left px-4 py-3 text-xs text-slate-400 uppercase tracking-wider">Role</th>
                <th className="text-left px-4 py-3 text-xs text-slate-400 uppercase tracking-wider">Last Login</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {(users?.users ?? []).map((u: any) => (
                <tr key={u.id} className="hover:bg-slate-700/20">
                  <td className="px-5 py-3">
                    <p className="font-medium text-white">{u.name}</p>
                    <p className="text-[11px] text-slate-500">{u.email}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-300 capitalize">{u.role}</td>
                  <td className="px-4 py-3 text-slate-400 text-xs">{u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "Never"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Audit */}
      {tab === "audit" && (
        <div className="bg-slate-800 border border-slate-700 rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700">
                <th className="text-left px-5 py-3 text-xs text-slate-400 uppercase tracking-wider">Action</th>
                <th className="text-left px-4 py-3 text-xs text-slate-400 uppercase tracking-wider">Entity</th>
                <th className="text-left px-4 py-3 text-xs text-slate-400 uppercase tracking-wider">By</th>
                <th className="text-left px-4 py-3 text-xs text-slate-400 uppercase tracking-wider">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {(audit?.logs ?? []).map((log: any) => (
                <tr key={log.id} className="hover:bg-slate-700/20">
                  <td className="px-5 py-3 font-mono text-xs text-violet-400">{log.action}</td>
                  <td className="px-4 py-3 text-slate-300 capitalize">{log.entityType}</td>
                  <td className="px-4 py-3 text-slate-400 text-xs">{log.user?.name ?? log.superAdmin?.name ?? "System"}</td>
                  <td className="px-4 py-3 text-slate-500 text-xs">{new Date(log.createdAt).toLocaleString()}</td>
                </tr>
              ))}
              {(audit?.logs ?? []).length === 0 && (
                <tr><td colSpan={4} className="text-center py-8 text-slate-500">No audit logs</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
