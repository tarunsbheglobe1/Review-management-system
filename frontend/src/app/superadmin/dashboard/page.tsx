"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Building2, Users, Star, Brain, DollarSign, Activity,
  CheckCircle2, Clock, XCircle, AlertTriangle, TrendingUp,
  RefreshCw, Server,
} from "lucide-react";
import { superAdminApi } from "@/lib/api";
import Link from "next/link";

const item = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 } };
const container = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.06 } } };

const RANGES = [
  { key: "7d",        label: "Last 7 Days" },
  { key: "15d",       label: "Last 15 Days" },
  { key: "thisMonth", label: "This Month" },
  { key: "lastMonth", label: "Last Month" },
  { key: "thisYear",  label: "This Year" },
  { key: "lastYear",  label: "Last Year" },
  { key: "all",       label: "All Time" },
] as const;
type RangeKey = typeof RANGES[number]["key"];

function Widget({ title, value, sub, icon: Icon, color, href }: {
  title: string; value: string | number; sub?: string;
  icon: React.ElementType; color: string; href?: string;
}) {
  const content = (
    <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl p-5 hover:border-slate-300 dark:hover:border-slate-600 transition-colors h-full">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{title}</p>
          <p className={`text-2xl font-bold ${color}`}>{value}</p>
          {sub && <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{sub}</p>}
        </div>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center bg-slate-100 dark:bg-slate-700`}>
          <Icon className={`w-5 h-5 ${color}`} />
        </div>
      </div>
    </div>
  );
  if (href) return <Link href={href} className="block">{content}</Link>;
  return content;
}

function StatusDot({ healthy }: { healthy: boolean }) {
  return <span className={`inline-block w-2 h-2 rounded-full ${healthy ? "bg-green-400 animate-pulse" : "bg-red-400"}`} />;
}

export default function SuperAdminDashboard() {
  const [range, setRange] = useState<RangeKey>("7d");

  // queryKey includes `range` so switching the selector triggers a fresh
  // fetch and the widgets update immediately — no separate "apply" step.
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["sa-dashboard", range],
    queryFn: async () => (await superAdminApi.getDashboard({ range })).data.data,
    refetchInterval: 30_000,
  });

  const { data: health } = useQuery({
    queryKey: ["sa-health"],
    queryFn: async () => (await superAdminApi.getSystemHealth()).data.data,
    refetchInterval: 60_000,
  });

  const d = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Platform Dashboard</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Real-time overview of all tenants and platform health</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value as RangeKey)}
            className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl text-sm text-slate-600 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-violet-500/40"
          >
            {RANGES.map((r) => (
              <option key={r.key} value={r.key}>{r.label}</option>
            ))}
          </select>
          <button onClick={() => refetch()} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 text-sm transition">
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => <div key={i} className="h-28 rounded-2xl bg-white dark:bg-slate-800 animate-pulse" />)}
        </div>
      ) : (
        <>
          {/* Tenant Stats */}
          <div>
            <h2 className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-3">Tenant Overview</h2>
            <motion.div variants={container} initial="hidden" animate="show" className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
              <motion.div variants={item}><Widget title="Total Tenants"   value={d?.tenants?.total     ?? 0} sub={`+${d?.tenants?.newInRange ?? 0} ${d?.range?.label ?? ""}`} icon={Building2} color="text-violet-400" href="/superadmin/tenants" /></motion.div>
              <motion.div variants={item}><Widget title="Active"          value={d?.tenants?.active    ?? 0} icon={CheckCircle2}  color="text-green-400"  /></motion.div>
              <motion.div variants={item}><Widget title="On Trial"        value={d?.tenants?.trial     ?? 0} icon={Clock}         color="text-amber-400"  /></motion.div>
              <motion.div variants={item}><Widget title="Suspended"       value={d?.tenants?.suspended ?? 0} icon={XCircle}       color="text-red-400"    /></motion.div>
              <motion.div variants={item}><Widget title="Expired"         value={d?.tenants?.expired   ?? 0} icon={AlertTriangle} color="text-orange-400" /></motion.div>
            </motion.div>
          </div>

          {/* Platform Stats — value is for the selected range, sub shows the all-time total */}
          <div>
            <h2 className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-3">
              Platform Metrics <span className="normal-case text-slate-400 dark:text-slate-500">· {d?.range?.label ?? "Last 7 Days"}</span>
            </h2>
            <motion.div variants={container} initial="hidden" animate="show" className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <motion.div variants={item}>
                <Widget
                  title="New Users"
                  value={d?.users?.newInRange ?? 0}
                  sub={`${d?.users?.total ?? 0} total`}
                  icon={Users}
                  color="text-blue-400"
                  href="/superadmin/users"
                />
              </motion.div>
              <motion.div variants={item}>
                <Widget
                  title="Reviews"
                  value={d?.reviews?.inRange ?? 0}
                  sub={`${d?.reviews?.total ?? 0} total · Google ${d?.reviews?.channels?.google?.inRange ?? 0} · Booking.com ${d?.reviews?.channels?.booking?.inRange ?? 0} · Expedia ${d?.reviews?.channels?.expedia?.inRange ?? 0} · Agoda ${d?.reviews?.channels?.agoda?.inRange ?? 0} · TripAdvisor ${d?.reviews?.channels?.tripadvisor?.inRange ?? 0}`}
                  icon={Star}
                  color="text-yellow-400"
                />
              </motion.div>
              <motion.div variants={item}>
                <Widget
                  title="Replies Sent"
                  value={d?.replies?.inRange ?? 0}
                  sub={`${d?.replies?.total ?? 0} total · Google ${d?.replies?.channels?.google?.inRange ?? 0} · Booking.com ${d?.replies?.channels?.booking?.inRange ?? 0} · Expedia ${d?.replies?.channels?.expedia?.inRange ?? 0} · Agoda ${d?.replies?.channels?.agoda?.inRange ?? 0} · TripAdvisor ${d?.replies?.channels?.tripadvisor?.inRange ?? 0}`}
                  icon={Brain}
                  color="text-purple-400"
                />
              </motion.div>
              <motion.div variants={item}>
                <Widget
                  title="Revenue"
                  value={`$${(d?.revenue?.inRange ?? 0).toFixed(2)}`}
                  sub={`$${(d?.revenue?.total ?? 0).toFixed(2)} total`}
                  icon={DollarSign}
                  color="text-emerald-400"
                />
              </motion.div>
            </motion.div>
          </div>

          {/* System Health */}
          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl p-5">
              <div className="flex items-center gap-2 mb-4">
                <Server className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">System Health</h3>
                <StatusDot healthy={health?.overall === "healthy"} />
              </div>
              <div className="space-y-3">
                {Object.entries(health?.checks ?? {}).map(([key, val]: any) => (
                  <div key={key} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <StatusDot healthy={val.status === "healthy"} />
                      <span className="text-slate-600 dark:text-slate-300 capitalize">{key}</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500">
                      {val.latencyMs !== undefined && <span>{val.latencyMs}ms</span>}
                      <span className={val.status === "healthy" ? "text-green-400" : "text-red-400"}>{val.status}</span>
                    </div>
                  </div>
                ))}
                {health?.uptime !== undefined && (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-500 dark:text-slate-400">Uptime</span>
                    <span className="text-slate-600 dark:text-slate-300">{Math.floor(health.uptime / 3600)}h {Math.floor((health.uptime % 3600) / 60)}m</span>
                  </div>
                )}
              </div>
            </div>

            {/* Recent Tenants */}
            <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Tenants</h3>
                </div>
                <Link href="/superadmin/tenants" className="text-xs text-violet-400 hover:text-violet-300">View all</Link>
              </div>
              <div className="space-y-3">
                {(d?.recentTenants ?? []).slice(0, 5).map((t: any) => (
                  <div key={t.id} className="flex items-center justify-between text-sm">
                    <div>
                      <Link href={`/superadmin/tenants/${t.id}`} className="text-slate-900 dark:text-white font-medium hover:text-violet-400 transition">{t.name}</Link>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">{t.email}</p>
                    </div>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                      t.status === "active"    ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400" :
                      t.status === "trial"     ? "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400" :
                      t.status === "suspended" ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400"   : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400"
                    }`}>{t.status}</span>
                  </div>
                ))}
                {(!d?.recentTenants || d.recentTenants.length === 0) && (
                  <p className="text-slate-400 dark:text-slate-500 text-sm text-center py-4">No tenants yet</p>
                )}
              </div>
            </div>
          </div>

          {/* Recent Logins */}
          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl p-5">
            <div className="flex items-center gap-2 mb-4">
              <Activity className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent User Logins</h3>
            </div>
            <div className="space-y-2">
              {(d?.recentLogins ?? []).slice(0, 8).map((u: any) => (
                <div key={u.id} className="flex items-center justify-between text-sm py-1.5 border-b border-slate-100 dark:border-slate-700/50 last:border-0">
                  <div className="flex items-center gap-3">
                    <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-900 dark:text-white">
                      {u.name?.charAt(0) || "?"}
                    </div>
                    <div>
                      <p className="text-slate-700 dark:text-slate-200 font-medium">{u.name}</p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">{u.email}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-500 dark:text-slate-400">{u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "Never"}</p>
                    <p className="text-[10px] text-slate-300 dark:text-slate-600 capitalize">{u.role}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
