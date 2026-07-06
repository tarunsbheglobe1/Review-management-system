"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, RefreshCw, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { superAdminApi } from "@/lib/api";

export default function AuditPage() {
  const [page, setPage]   = useState(1);
  const [search, setSearch] = useState("");
  const [actor, setActor] = useState<"" | "superadmin" | "user">("");

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["sa-audit", page, search, actor],
    queryFn: async () => (await superAdminApi.getAuditLogs({ page, limit: 50, search: search || undefined, actor: actor || undefined })).data.data,
    placeholderData: (prev) => prev,
  });

  const logs  = data?.logs  ?? [];
  const total = data?.total ?? 0;
  const pages = data?.pages ?? 1;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Audit Logs</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{total} total log entries</p>
        </div>
        <button onClick={() => refetch()} className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <div className="flex gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
          <input placeholder="Search actions…" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-9 pr-4 py-2 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40" />
        </div>
        <select value={actor} onChange={e => { setActor(e.target.value as any); setPage(1); }}
          className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl text-sm text-slate-600 dark:text-slate-300 focus:outline-none">
          <option value="">All actors</option>
          <option value="superadmin">Super Admin</option>
          <option value="user">User</option>
        </select>
      </div>

      <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-700">
                <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Action</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Entity</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Description</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Actor</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">IP</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
              {isLoading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 6 }).map((_, j) => (
                      <td key={j} className="px-5 py-3"><div className="h-3 rounded bg-slate-100 dark:bg-slate-700 animate-pulse" /></td>
                    ))}
                  </tr>
                ))
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-slate-400 dark:text-slate-500">
                    <FileText className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    No audit logs found
                  </td>
                </tr>
              ) : logs.map((log: any) => (
                <tr key={log.id} className="hover:bg-slate-100 dark:hover:bg-slate-700/20 transition-colors">
                  <td className="px-5 py-3">
                    <span className="font-mono text-xs text-violet-700 bg-violet-100 dark:text-violet-400 dark:bg-violet-900/20 px-2 py-0.5 rounded">{log.action}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-slate-600 dark:text-slate-300 capitalize">{log.entityType}</span>
                    {log.entityId && <span className="text-slate-300 dark:text-slate-600 text-[10px] ml-1">#{log.entityId.slice(0, 8)}</span>}
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 max-w-xs truncate text-xs">{log.description}</td>
                  <td className="px-4 py-3">
                    {log.superAdmin ? (
                      <div>
                        <span className="text-[10px] bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 px-1.5 py-0.5 rounded font-semibold">SA</span>
                        <span className="text-slate-600 dark:text-slate-300 text-xs ml-1.5">{log.superAdmin.name}</span>
                      </div>
                    ) : log.user ? (
                      <span className="text-slate-600 dark:text-slate-300 text-xs">{log.user.name}</span>
                    ) : (
                      <span className="text-slate-300 dark:text-slate-600 text-xs">System</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-400 dark:text-slate-500 text-xs font-mono">{log.ipAddress ?? "—"}</td>
                  <td className="px-4 py-3 text-slate-400 dark:text-slate-500 text-xs">{new Date(log.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100 dark:border-slate-700">
            <p className="text-xs text-slate-400 dark:text-slate-500">Page {page} of {pages}</p>
            <div className="flex gap-2">
              <button disabled={page === 1} onClick={() => setPage(p => p - 1)} className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 disabled:opacity-30">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 disabled:opacity-30">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
