"use client";

import { useState, Fragment } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Globe2, RefreshCw, PlugZap, Power, KeyRound, FileText, Loader2, CheckCircle2, XCircle,
  AlertCircle, Building2, Star, Search,
} from "lucide-react";
import { superAdminBookingApi } from "@/lib/api";

interface Connection {
  id: string;
  businessName: string;
  businessSlug: string;
  hotelId: string;
  bookingHotelId: string;
  usernameMasked: string;
  environment: string;
  apiEnabled: boolean;
  autoSyncEnabled: boolean;
  healthStatus: string | null;
  lastSyncAt: string | null;
  lastSuccessfulSyncAt: string | null;
  lastError: string | null;
  reviewCount: number;
  failedSyncs: number;
}

const TABS = [
  { key: "connections", label: "Connections", icon: Globe2 },
  { key: "properties", label: "Properties", icon: Building2 },
  { key: "reviews", label: "Reviews", icon: Star },
] as const;

export default function SuperAdminBookingPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("connections");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2"><Globe2 className="w-6 h-6" /> Booking.com Integration Console</h1>
        <p className="text-sm text-slate-400 mt-1">Every tenant's connections, properties, and reviews — full cross-tenant visibility</p>
      </div>

      <div className="flex gap-1 border-b border-slate-800">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition ${
                tab === t.key ? "border-red-500 text-white" : "border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === "connections" && <ConnectionsTab />}
      {tab === "properties" && <PropertiesTab />}
      {tab === "reviews" && <ReviewsTab />}
    </div>
  );
}

function ConnectionsTab() {
  const qc = useQueryClient();
  const [expanded, setExpanded] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["sa-booking-connections"],
    queryFn: () => superAdminBookingApi.getConnections().then((r) => r.data.data as Connection[]),
    refetchInterval: 30_000,
  });

  const { data: logs } = useQuery({
    queryKey: ["sa-booking-logs", expanded],
    queryFn: () => superAdminBookingApi.getLogs(expanded!).then((r) => r.data.data),
    enabled: !!expanded,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["sa-booking-connections"] });

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => (enabled ? superAdminBookingApi.enable(id) : superAdminBookingApi.disable(id)),
    onSuccess: () => { invalidate(); toast.success("Updated"); },
  });

  const testMutation = useMutation({
    mutationFn: (id: string) => superAdminBookingApi.testConnection(id),
    onSuccess: (res) => toast[res.data.success ? "success" : "error"](res.data.message),
  });

  const forceSyncMutation = useMutation({
    mutationFn: (id: string) => superAdminBookingApi.forceSync(id),
    onSuccess: (res) => { invalidate(); toast.success(`Sync ${res.data.data.status}: ${res.data.data.newReviews} new reviews`); },
  });

  const resetMutation = useMutation({
    mutationFn: (id: string) => superAdminBookingApi.resetCredentials(id),
    onSuccess: () => { invalidate(); toast.success("Credentials reset — tenant must reconnect"); },
  });

  const connections = data ?? [];

  return (
    <div className="rounded-2xl border border-slate-700 bg-slate-900 overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-slate-800/50 text-xs text-slate-400 uppercase">
          <tr>
            <th className="text-left px-4 py-3">Tenant</th>
            <th className="text-left px-4 py-3">Hotel</th>
            <th className="text-left px-4 py-3">Env</th>
            <th className="text-left px-4 py-3">Status</th>
            <th className="text-left px-4 py-3">Reviews</th>
            <th className="text-left px-4 py-3">Failed Syncs</th>
            <th className="text-left px-4 py-3">Last Sync</th>
            <th className="text-left px-4 py-3">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800">
          {isLoading ? (
            <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">Loading…</td></tr>
          ) : connections.length === 0 ? (
            <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">No Booking.com connections configured yet</td></tr>
          ) : (
            connections.map((c) => (
              <Fragment key={c.id}>
                <tr className="hover:bg-slate-800/40 transition">
                  <td className="px-4 py-3 text-white font-medium">{c.businessName}</td>
                  <td className="px-4 py-3 text-slate-300">{c.bookingHotelId}</td>
                  <td className="px-4 py-3 text-slate-400 capitalize">{c.environment}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                      c.healthStatus === "healthy" ? "bg-emerald-900/30 text-emerald-400" :
                      c.healthStatus === "degraded" ? "bg-amber-900/30 text-amber-400" :
                      c.healthStatus === "error" ? "bg-red-900/30 text-red-400" : "bg-slate-800 text-slate-400"
                    }`}>
                      {c.healthStatus === "healthy" ? <CheckCircle2 className="w-3 h-3" /> : c.healthStatus === "error" ? <XCircle className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                      {c.healthStatus ?? "unknown"} {c.apiEnabled ? "" : "· disabled"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-300">{c.reviewCount}</td>
                  <td className="px-4 py-3 text-slate-300">{c.failedSyncs}</td>
                  <td className="px-4 py-3 text-slate-400 text-xs">{c.lastSyncAt ? new Date(c.lastSyncAt).toLocaleString() : "Never"}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <button title="Test connection" onClick={() => testMutation.mutate(c.id)} className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition"><PlugZap className="w-3.5 h-3.5" /></button>
                      <button title="Force sync" onClick={() => forceSyncMutation.mutate(c.id)} className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition">
                        {forceSyncMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                      </button>
                      <button title={c.apiEnabled ? "Disable" : "Enable"} onClick={() => toggleMutation.mutate({ id: c.id, enabled: !c.apiEnabled })} className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition"><Power className="w-3.5 h-3.5" /></button>
                      <button title="Reset credentials" onClick={() => resetMutation.mutate(c.id)} className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition"><KeyRound className="w-3.5 h-3.5" /></button>
                      <button title="View logs" onClick={() => setExpanded(expanded === c.id ? null : c.id)} className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition"><FileText className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
                {expanded === c.id && (
                  <tr>
                    <td colSpan={8} className="px-4 py-3 bg-slate-800/30">
                      <p className="text-xs font-semibold text-slate-300 mb-2">Sync Logs</p>
                      {c.lastError && <p className="text-xs text-red-400 mb-2">Last error: {c.lastError}</p>}
                      <div className="space-y-1 max-h-48 overflow-y-auto">
                        {(logs ?? []).length === 0 && <p className="text-xs text-slate-500">No sync logs yet.</p>}
                        {(logs ?? []).map((log: any) => (
                          <div key={log.id} className="flex items-center justify-between text-xs text-slate-400 px-2 py-1 rounded bg-slate-900/50">
                            <span className={log.status === "SUCCESS" ? "text-emerald-400" : log.status === "FAILED" ? "text-red-400" : "text-amber-400"}>{log.status}</span>
                            <span>{log.newReviews} new / {log.reviewsFetched} fetched</span>
                            <span>{new Date(log.startedAt).toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

interface SuperAdminProperty {
  hotelId: string;
  name: string;
  propertyType: string | null;
  city: string | null;
  country: string | null;
  businessId: string;
  businessName: string;
  businessSlug: string;
  bookingConfigured: boolean;
  bookingHotelId: string | null;
  apiEnabled: boolean;
  healthStatus: string | null;
  reviewCount: number;
}

function PropertiesTab() {
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["sa-booking-properties"],
    queryFn: () => superAdminBookingApi.getAllProperties().then((r) => r.data.data as SuperAdminProperty[]),
  });

  const properties = (data ?? []).filter((p) =>
    !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.businessName.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-3">
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search property or tenant…"
          className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-700 bg-slate-900 text-white placeholder:text-slate-500"
        />
      </div>
      <div className="rounded-2xl border border-slate-700 bg-slate-900 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-800/50 text-xs text-slate-400 uppercase">
            <tr>
              <th className="text-left px-4 py-3">Property</th>
              <th className="text-left px-4 py-3">Tenant</th>
              <th className="text-left px-4 py-3">Location</th>
              <th className="text-left px-4 py-3">Booking.com</th>
              <th className="text-left px-4 py-3">Reviews</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">Loading…</td></tr>
            ) : properties.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">No properties found across any tenant</td></tr>
            ) : (
              properties.map((p) => (
                <tr key={`${p.businessId}:${p.hotelId}`} className="hover:bg-slate-800/40 transition">
                  <td className="px-4 py-3 text-white font-medium">{p.name}</td>
                  <td className="px-4 py-3 text-slate-300">{p.businessName}</td>
                  <td className="px-4 py-3 text-slate-400">{[p.city, p.country].filter(Boolean).join(", ") || "-"}</td>
                  <td className="px-4 py-3">
                    {p.bookingConfigured ? (
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${p.apiEnabled ? "bg-emerald-900/30 text-emerald-400" : "bg-slate-800 text-slate-400"}`}>
                        {p.apiEnabled ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                        {p.apiEnabled ? "Connected" : "Configured (disabled)"}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">Not configured</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-300">{p.reviewCount}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface SuperAdminReview {
  id: string;
  guestName: string;
  overallScore: number;
  headline: string | null;
  createdTimestamp: string;
  hotelId: string;
  isReplied: boolean;
  business: { id: string; name: string; slug: string };
}

function ReviewsTab() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["sa-booking-reviews", search, page],
    queryFn: () =>
      superAdminBookingApi
        .getAllReviews({ search: search || undefined, page, limit: 20 })
        .then((r) => r.data.data as { reviews: SuperAdminReview[]; total: number; totalPages: number }),
    placeholderData: (prev) => prev,
  });

  const reviews = data?.reviews ?? [];

  return (
    <div className="space-y-3">
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search guest name or headline…"
          className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-700 bg-slate-900 text-white placeholder:text-slate-500"
        />
      </div>
      <div className="rounded-2xl border border-slate-700 bg-slate-900 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-800/50 text-xs text-slate-400 uppercase">
            <tr>
              <th className="text-left px-4 py-3">Date</th>
              <th className="text-left px-4 py-3">Tenant</th>
              <th className="text-left px-4 py-3">Guest</th>
              <th className="text-left px-4 py-3">Headline</th>
              <th className="text-left px-4 py-3">Score</th>
              <th className="text-left px-4 py-3">Reply</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">Loading…</td></tr>
            ) : reviews.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No reviews found across any tenant</td></tr>
            ) : (
              reviews.map((r) => (
                <tr key={r.id} className="hover:bg-slate-800/40 transition">
                  <td className="px-4 py-3 text-slate-400 whitespace-nowrap">{new Date(r.createdTimestamp).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-slate-300">{r.business.name}</td>
                  <td className="px-4 py-3 text-white font-medium">{r.guestName}</td>
                  <td className="px-4 py-3 text-slate-400 max-w-[220px] truncate">{r.headline || "-"}</td>
                  <td className="px-4 py-3 font-semibold text-amber-400">{r.overallScore}/10</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.isReplied ? "bg-emerald-900/30 text-emerald-400" : "bg-amber-900/30 text-amber-400"}`}>
                      {r.isReplied ? "Replied" : "Not replied"}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-slate-500">Page {page} of {data.totalPages} · {data.total} reviews</p>
          <div className="flex gap-1">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 disabled:opacity-40">Prev</button>
            <button onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))} disabled={page === data.totalPages} className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
    </div>
  );
}
