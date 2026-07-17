"use client";

import { useState, useMemo, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueries } from "@tanstack/react-query";
import { Link2, Search, ChevronRight } from "lucide-react";
import { superAdminApi, superAdminGoogleApi } from "@/lib/api";
import { CHANNELS } from "@/lib/channelRegistry";
import { Connection, Status, statusOf, StatusBadge } from "@/components/channels/shared";
import { PropertyDashboard } from "@/components/channels/PropertyDashboard";

interface Tenant { id: string; name: string; }

// Which view renders is driven purely by ?view= (set by the Super Admin
// sidebar's "Channel Dashboard" / "Property Dashboard" links) — no in-page
// switcher, since the sidebar is already the navigation for this.
type View = "dashboard" | "mapping";

function isView(v: string | null): v is View {
  return v === "dashboard" || v === "mapping";
}

export default function ChannelsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tenantId, setTenantId] = useState("");
  const [view, setViewState] = useState<View>(() => {
    const v = searchParams.get("view");
    return isView(v) ? v : "dashboard";
  });
  const [dashSearch, setDashSearch] = useState("");

  // The sidebar's links navigate to this same route with a different
  // ?view= — since that's a shallow transition the component stays
  // mounted, so react to the param changing rather than only reading it once.
  useEffect(() => {
    const v = searchParams.get("view");
    if (isView(v) && v !== view) setViewState(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const { data: tenantsData, isLoading: tenantsLoading } = useQuery({
    queryKey: ["sa-channels-tenants"],
    queryFn: () => superAdminApi.getTenants({ limit: 500 }).then((r) => r.data.data.tenants as Tenant[]),
  });
  const tenants = tenantsData ?? [];

  // Google is OAuth-connected per-tenant, not a multi-property adapter like
  // the other channels — fetched separately so it can still show real
  // connected-tenant counts here instead of always reading as "0 / Not Configured".
  const { data: googleConnections } = useQuery({
    queryKey: ["sa-google-connections"],
    queryFn: () => superAdminGoogleApi.getConnections().then((r) => r.data.data as { businessId: string; isConnected: boolean }[]),
    refetchInterval: 30_000,
  });
  const googleConnectedCount = (googleConnections ?? []).filter((g) => g.isConnected).length;

  const adapterChannels = useMemo(() => CHANNELS.filter((c) => c.adapter), []);

  const results = useQueries({
    queries: adapterChannels.map((c) => ({
      queryKey: ["sa-channel-connections", c.key],
      queryFn: () => c.adapter!.getConnections().then((r) => r.data.data as Connection[]),
      refetchInterval: 30_000,
    })),
  });

  const connectionsByChannel = useMemo(() => {
    const map: Record<string, Connection[]> = {};
    adapterChannels.forEach((c, i) => { map[c.key] = results[i].data ?? []; });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adapterChannels, JSON.stringify(results.map((r) => r.dataUpdatedAt))]);

  const isLoadingAny = results.some((r) => r.isLoading);

  // ── Channel Dashboard rows — platform-wide across every tenant, no tenant filter ──
  const dashboardRows = CHANNELS.map((c) => {
    if (c.key === "google") {
      return {
        channel: c,
        count: googleConnectedCount,
        status: (googleConnectedCount > 0 ? "connected" : "notConfigured") as Status,
        lastSync: null as string | null,
      };
    }
    const conns = connectionsByChannel[c.key] ?? [];
    const lastSync = conns.reduce<string | null>((max, x) => (x.lastSyncAt && (!max || x.lastSyncAt > max) ? x.lastSyncAt : max), null);
    return {
      channel: c,
      count: conns.length,
      status: c.mode === "comingSoon" ? "notConfigured" as Status : c.mode === "oauth" ? "notConfigured" as Status : statusOf(conns),
      lastSync,
    };
  }).filter((r) => !dashSearch || r.channel.label.toLowerCase().includes(dashSearch.toLowerCase()));

  const openChannelPage = (key: string) => {
    router.push(tenantId ? `/superadmin/channels/${key}?tenantId=${tenantId}` : `/superadmin/channels/${key}`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500 mb-1.5">
          <span>Super Admin</span> <ChevronRight className="w-3 h-3" /> <span className="text-slate-600 dark:text-slate-300">Channels</span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2"><Link2 className="w-6 h-6" /> Channels</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Manage OTA integrations, credentials, API settings, and property mappings for each tenant</p>
      </div>

      {view === "dashboard" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Channel Dashboard</h2>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input value={dashSearch} onChange={(e) => setDashSearch(e.target.value)} placeholder="Filter channels…"
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white" />
            </div>
          </div>
          <p className="text-xs text-slate-400 dark:text-slate-500 -mt-1">Platform-wide status across all tenants. Click a channel to view and manage a specific tenant's properties.</p>
          <div className="rounded-2xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-white/50 dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400 uppercase">
                  <tr>
                    <th className="text-left px-4 py-3">Channel</th>
                    <th className="text-left px-4 py-3">Status</th>
                    <th className="text-left px-4 py-3">Properties Connected</th>
                    <th className="text-left px-4 py-3">Last Sync</th>
                    <th className="text-left px-4 py-3">API Version</th>
                    <th className="text-left px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white dark:divide-slate-800">
                  {isLoadingAny ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">Loading…</td></tr>
                  ) : (
                    dashboardRows.map((r) => (
                      <tr
                        key={r.channel.key}
                        onClick={() => openChannelPage(r.channel.key)}
                        className="hover:bg-white/40 dark:hover:bg-slate-800/40 transition cursor-pointer"
                      >
                        <td className="px-4 py-3 text-slate-900 dark:text-white font-medium"><span className="mr-1.5">{r.channel.logo}</span>{r.channel.label}</td>
                        <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.count}</td>
                        <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{r.lastSync ? new Date(r.lastSync).toLocaleString() : "Never"}</td>
                        <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{r.channel.apiVersion}</td>
                        <td className="px-4 py-3">
                          <button
                            onClick={(e) => { e.stopPropagation(); openChannelPage(r.channel.key); }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
                          >
                            View Properties <ChevronRight className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {view === "mapping" && (
        <PropertyDashboard
          tenants={tenants}
          tenantsLoading={tenantsLoading}
          adapterChannels={adapterChannels}
          connectionsByChannel={connectionsByChannel}
          isLoadingAny={isLoadingAny}
          tenantId={tenantId}
          onSelectTenant={setTenantId}
        />
      )}
    </div>
  );
}
