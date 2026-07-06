"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2, Plus, Search, Filter, MoreVertical, Play,
  Pause, Eye, Trash2, LogIn, RefreshCw, ChevronLeft, ChevronRight,
  CheckCircle2, Clock, XCircle, AlertTriangle,
} from "lucide-react";
import { superAdminApi } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { withBasePath } from "@/lib/utils";
import { toast } from "sonner";
import Cookies from "js-cookie";

interface MenuPos { id: string; top: number; right: number; }

function RowMenu({ pos, onClose, children }: { pos: MenuPos; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = () => onClose();
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", handleClick);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      style={{ position: "fixed", top: pos.top, right: pos.right }}
      className="z-50 w-44 bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-700 rounded-xl shadow-xl py-1"
      onClick={onClose}
    >
      {children}
    </div>,
    document.body
  );
}

const STATUS_COLORS: Record<string, string> = {
  active:    "bg-green-100 text-green-700 border-green-300 dark:bg-green-900/40 dark:text-green-400 dark:border-green-700/50",
  trial:     "bg-amber-100 text-amber-700 border-amber-300 dark:bg-amber-900/40 dark:text-amber-400 dark:border-amber-700/50",
  suspended: "bg-red-100 text-red-700 border-red-300 dark:bg-red-900/40 dark:text-red-400 dark:border-red-700/50",
  expired:   "bg-orange-100 text-orange-700 border-orange-300 dark:bg-orange-900/40 dark:text-orange-400 dark:border-orange-700/50",
  inactive:  "bg-slate-100/40 dark:bg-slate-700/40 text-slate-500 dark:text-slate-400 border-slate-300/50 dark:border-slate-600/50",
};
const STATUS_ICONS: Record<string, React.ElementType> = {
  active: CheckCircle2, trial: Clock, suspended: XCircle,
  expired: AlertTriangle, inactive: AlertTriangle,
};

function StatusBadge({ status }: { status: string }) {
  const Icon = STATUS_ICONS[status] ?? AlertTriangle;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${STATUS_COLORS[status] ?? STATUS_COLORS.inactive}`}>
      <Icon className="w-3 h-3" />{status}
    </span>
  );
}

export default function TenantsPage() {
  const router       = useRouter();
  const qc           = useQueryClient();
  const { login: storeLogin } = useAuthStore();

  const [page, setPage]       = useState(1);
  const [search, setSearch]   = useState("");
  const [status, setStatus]   = useState("");
  const [menu, setMenu]       = useState<MenuPos | null>(null);
  const [suspendId, setSuspendId] = useState<string | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["sa-tenants", page, search, status],
    queryFn: async () => (await superAdminApi.getTenants({ page, limit: 20, search: search || undefined, status: status || undefined })).data.data,
    placeholderData: (prev) => prev,
  });

  const suspendMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => superAdminApi.suspendTenant(id, reason),
    onSuccess: () => { toast.success("Tenant suspended"); qc.invalidateQueries({ queryKey: ["sa-tenants"] }); setSuspendId(null); setSuspendReason(""); },
    onError: () => toast.error("Failed to suspend tenant"),
  });

  const activateMutation = useMutation({
    mutationFn: (id: string) => superAdminApi.activateTenant(id),
    onSuccess: () => { toast.success("Tenant activated"); qc.invalidateQueries({ queryKey: ["sa-tenants"] }); },
    onError: () => toast.error("Failed to activate tenant"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => superAdminApi.deleteTenant(id),
    onSuccess: () => { toast.success("Tenant deleted"); qc.invalidateQueries({ queryKey: ["sa-tenants"] }); setDeleteId(null); },
    onError: () => toast.error("Failed to delete tenant"),
  });

  const handleImpersonate = async (id: string) => {
    try {
      const res = await superAdminApi.impersonate(id);
      const { token, user } = res.data.data;
      Cookies.set("auth_token", token, { expires: 1, sameSite: "lax" });
      storeLogin(token, user);
      toast.success(`Impersonating ${user.name}`);
      window.open(withBasePath("/dashboard"), "_blank");
    } catch {
      toast.error("Failed to impersonate tenant");
    }
  };

  const tenants  = data?.tenants ?? [];
  const total    = data?.total ?? 0;
  const pages    = data?.pages ?? 1;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Tenants</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{total} total tenants on the platform</p>
        </div>
        <Link href="/superadmin/tenants/new"
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-sm font-semibold shadow transition">
          <Plus className="w-4 h-4" /> New Tenant
        </Link>
      </div>

      {/* Filters */}
      <div className="flex gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
          <input
            type="text" placeholder="Search tenants…" value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-9 pr-4 py-2 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40"
          />
        </div>
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}
          className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl text-sm text-slate-600 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-violet-500/40">
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="trial">Trial</option>
          <option value="suspended">Suspended</option>
          <option value="expired">Expired</option>
        </select>
        <button onClick={() => refetch()} className="p-2 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80">
                <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Tenant</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Status</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Plan</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Hotels</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Users</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Expires</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 7 }).map((_, j) => (
                      <td key={j} className="px-5 py-4"><div className="h-4 rounded bg-slate-100 dark:bg-slate-700 animate-pulse" /></td>
                    ))}
                  </tr>
                ))
              ) : tenants.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-slate-400 dark:text-slate-500">
                    <Building2 className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    <p>No tenants found</p>
                  </td>
                </tr>
              ) : tenants.map((t: any) => (
                <tr key={t.id} className="hover:bg-slate-100 dark:hover:bg-slate-700/30 transition-colors group">
                  <td className="px-5 py-4">
                    <Link href={`/superadmin/tenants/${t.id}`}>
                      <p className="font-medium text-slate-900 dark:text-white group-hover:text-violet-400 transition">{t.name}</p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">{t.email}</p>
                    </Link>
                  </td>
                  <td className="px-4 py-4"><StatusBadge status={t.status ?? "inactive"} /></td>
                  <td className="px-4 py-4 text-slate-600 dark:text-slate-300 capitalize">{t.plan ?? "—"}</td>
                  <td className="px-4 py-4 text-slate-600 dark:text-slate-300">{t._count?.hotels ?? 0} / {t.maxHotels ?? "∞"}</td>
                  <td className="px-4 py-4 text-slate-600 dark:text-slate-300">{t._count?.users ?? 0} / {t.maxUsers ?? "∞"}</td>
                  <td className="px-4 py-4 text-slate-500 dark:text-slate-400 text-xs">
                    {t.expiresAt ? new Date(t.expiresAt).toLocaleDateString() : t.trialEndsAt ? `Trial ends ${new Date(t.trialEndsAt).toLocaleDateString()}` : "—"}
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end">
                      <button
                        onClick={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          setMenu(menu?.id === t.id ? null : { id: t.id, top: r.bottom + 4, right: window.innerWidth - r.right });
                        }}
                        className="p-1.5 rounded-lg hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">
                        <MoreVertical className="w-4 h-4" />
                      </button>
                      {menu && menu.id === t.id && (
                        <RowMenu pos={menu} onClose={() => setMenu(null)}>
                          <Link href={`/superadmin/tenants/${t.id}`} className="flex items-center gap-2 px-3 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition">
                            <Eye className="w-3.5 h-3.5" /> View Details
                          </Link>
                          <button onClick={() => handleImpersonate(t.id)} className="flex items-center gap-2 px-3 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition w-full">
                            <LogIn className="w-3.5 h-3.5" /> Login as Owner
                          </button>
                          <hr className="border-slate-100 dark:border-slate-700 my-1" />
                          {t.status === "suspended" ? (
                            <button onClick={() => activateMutation.mutate(t.id)} className="flex items-center gap-2 px-3 py-2 text-sm text-green-400 hover:bg-white dark:hover:bg-slate-800 transition w-full">
                              <Play className="w-3.5 h-3.5" /> Activate
                            </button>
                          ) : (
                            <button onClick={() => { setSuspendId(t.id); setMenu(null); }} className="flex items-center gap-2 px-3 py-2 text-sm text-amber-400 hover:bg-white dark:hover:bg-slate-800 transition w-full">
                              <Pause className="w-3.5 h-3.5" /> Suspend
                            </button>
                          )}
                          <button onClick={() => setDeleteId(t.id)} className="flex items-center gap-2 px-3 py-2 text-sm text-red-400 hover:bg-white dark:hover:bg-slate-800 transition w-full">
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </button>
                        </RowMenu>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100 dark:border-slate-700">
            <p className="text-xs text-slate-400 dark:text-slate-500">Page {page} of {pages}</p>
            <div className="flex gap-2">
              <button disabled={page === 1} onClick={() => setPage(p => p - 1)}
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 disabled:opacity-30 transition">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button disabled={page >= pages} onClick={() => setPage(p => p + 1)}
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 disabled:opacity-30 transition">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Suspend Modal */}
      {suspendId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={() => setSuspendId(null)}>
          <div className="bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-700 rounded-2xl p-6 w-full max-w-md mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-slate-900 dark:text-white font-semibold mb-1">Suspend Tenant</h3>
            <p className="text-slate-500 dark:text-slate-400 text-sm mb-4">The tenant will lose access immediately. Provide a reason.</p>
            <textarea value={suspendReason} onChange={e => setSuspendReason(e.target.value)}
              placeholder="Reason for suspension…"
              className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-red-500/40 resize-none h-20 mb-4" />
            <div className="flex gap-3 justify-end">
              <button onClick={() => setSuspendId(null)} className="px-4 py-2 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">Cancel</button>
              <button onClick={() => suspendMutation.mutate({ id: suspendId, reason: suspendReason })}
                disabled={suspendMutation.isPending}
                className="px-4 py-2 text-sm font-semibold bg-red-600 hover:bg-red-700 text-white rounded-xl transition disabled:opacity-50">
                {suspendMutation.isPending ? "Suspending…" : "Suspend Tenant"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={() => setDeleteId(null)}>
          <div className="bg-slate-50 dark:bg-slate-900 border border-red-300 dark:border-red-700/50 rounded-2xl p-6 w-full max-w-md mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-red-400 font-semibold mb-1">Delete Tenant?</h3>
            <p className="text-slate-500 dark:text-slate-400 text-sm mb-4">This action is permanent. All tenant data will be erased.</p>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setDeleteId(null)} className="px-4 py-2 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">Cancel</button>
              <button onClick={() => deleteMutation.mutate(deleteId!)}
                disabled={deleteMutation.isPending}
                className="px-4 py-2 text-sm font-semibold bg-red-600 hover:bg-red-700 text-white rounded-xl transition disabled:opacity-50">
                {deleteMutation.isPending ? "Deleting…" : "Delete Permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
