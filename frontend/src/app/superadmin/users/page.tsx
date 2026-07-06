"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Users, Search, RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";
import { superAdminApi } from "@/lib/api";
import Link from "next/link";

export default function UsersPage() {
  const [page, setPage]     = useState(1);
  const [search, setSearch] = useState("");

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["sa-users", page, search],
    queryFn: async () => (await superAdminApi.getTenants({ page, limit: 50, search: search || undefined })).data.data,
    placeholderData: (prev) => prev,
  });

  // Flatten users from all tenants
  const tenants = data?.tenants ?? [];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Users</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Users across all tenant accounts</p>
        </div>
        <button onClick={() => refetch()} className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
        <input placeholder="Search tenants…" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
          className="w-full pl-9 pr-4 py-2 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40" />
      </div>

      <div className="space-y-4">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-32 rounded-2xl bg-white dark:bg-slate-800 animate-pulse" />)
        ) : tenants.length === 0 ? (
          <div className="text-center py-16 text-slate-400 dark:text-slate-500">
            <Users className="w-8 h-8 mx-auto mb-2 opacity-30" />
            No tenants found
          </div>
        ) : tenants.map((t: any) => (
          <TenantUsersCard key={t.id} tenant={t} />
        ))}
      </div>
    </div>
  );
}

function TenantUsersCard({ tenant }: { tenant: any }) {
  const [open, setOpen] = useState(false);
  const { data } = useQuery({
    queryKey: ["sa-tenant-users", tenant.id],
    queryFn: async () => (await superAdminApi.getTenantUsers(tenant.id)).data.data,
    enabled: open,
  });

  const userList = data?.users ?? [];

  return (
    <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl overflow-hidden">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-100 dark:hover:bg-slate-700/30 transition-colors">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-violet-100 dark:bg-violet-900/40 border border-violet-300 dark:border-violet-700/40 flex items-center justify-center">
            <Users className="w-4 h-4 text-violet-400" />
          </div>
          <div className="text-left">
            <Link href={`/superadmin/tenants/${tenant.id}`} onClick={e => e.stopPropagation()} className="text-slate-900 dark:text-white font-semibold hover:text-violet-400 transition">{tenant.name}</Link>
            <p className="text-xs text-slate-400 dark:text-slate-500">{tenant.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm text-slate-500 dark:text-slate-400">{tenant._count?.users ?? 0} users</span>
          <span className={`w-2 h-2 rounded-full ${open ? "bg-violet-400" : "bg-slate-300 dark:bg-slate-600"}`} />
        </div>
      </button>
      {open && (
        <div className="border-t border-slate-100 dark:border-slate-700">
          {userList.length === 0 ? (
            <p className="text-slate-400 dark:text-slate-500 text-sm text-center py-6">No users in this tenant</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-white/60 dark:bg-slate-800/60">
                  <th className="text-left px-5 py-2 text-xs text-slate-400 dark:text-slate-500 uppercase tracking-wider">Name</th>
                  <th className="text-left px-4 py-2 text-xs text-slate-400 dark:text-slate-500 uppercase tracking-wider">Email</th>
                  <th className="text-left px-4 py-2 text-xs text-slate-400 dark:text-slate-500 uppercase tracking-wider">Role</th>
                  <th className="text-left px-4 py-2 text-xs text-slate-400 dark:text-slate-500 uppercase tracking-wider">Last Login</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/30">
                {userList.map((u: any) => (
                  <tr key={u.id} className="hover:bg-slate-100 dark:hover:bg-slate-700/20 transition-colors">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-900 dark:text-white">
                          {u.name?.charAt(0)}
                        </div>
                        <span className="text-slate-700 dark:text-slate-200 font-medium">{u.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{u.email}</td>
                    <td className="px-4 py-3">
                      <span className="capitalize text-xs bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-full">{u.role}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-400 dark:text-slate-500 text-xs">{u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "Never"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
