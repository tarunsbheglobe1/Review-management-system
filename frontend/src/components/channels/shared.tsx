"use client";

import { useState } from "react";
import { Search, Loader2, CheckCircle2, XCircle, Clock, AlertCircle, X, MapPin, Check } from "lucide-react";
import { ChannelDef } from "@/lib/channelRegistry";

export interface Connection {
  id: string;
  businessId: string;
  businessName: string;
  hotelId: string;
  propertyId?: string;
  bookingHotelId?: string;
  propertyName: string | null;
  apiEnabled: boolean;
  healthStatus: string | null;
  lastSyncAt: string | null;
  reviewCount: number;
  failedSyncs: number;
  usernameMasked?: string;
}

export type Status = "connected" | "pending" | "disconnected" | "notConfigured";

export function connectionListId(c: Connection) {
  return c.bookingHotelId ?? c.propertyId ?? c.hotelId;
}

export function statusOf(conns: Connection[]): Status {
  if (conns.length === 0) return "notConfigured";
  if (conns.some((c) => c.apiEnabled && c.healthStatus === "healthy")) return "connected";
  if (conns.some((c) => c.apiEnabled && c.healthStatus !== "error")) return "pending";
  if (conns.some((c) => c.apiEnabled)) return "disconnected"; // enabled but errored
  return "disconnected";
}

export const inputCls = "w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-500/40 focus:border-red-500/50 transition disabled:opacity-50 disabled:cursor-not-allowed";
export const labelCls = "block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5";

export function StatusBadge({ status }: { status: Status }) {
  const map: Record<Status, { cls: string; icon: any; label: string }> = {
    connected: { cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400", icon: CheckCircle2, label: "Connected" },
    pending: { cls: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400", icon: Clock, label: "Pending" },
    disconnected: { cls: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400", icon: XCircle, label: "Disconnected" },
    notConfigured: { cls: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400", icon: AlertCircle, label: "Not Configured" },
  };
  const { cls, icon: Icon, label } = map[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>
      <Icon className="w-3 h-3" /> {label}
    </span>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-700 sticky top-0 bg-white dark:bg-slate-800">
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

// ── "Search by name" picker — only rendered for channels whose adapter
// implements `search` (currently just TripAdvisor's Location Search).
// Finds the platform's numeric/opaque ID by name instead of requiring the
// admin to already know it.
function LocationSearchPicker({ channel, onPick }: { channel: ChannelDef; onPick: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<{ id: string; name: string; subtitle?: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pickedName, setPickedName] = useState<string | null>(null);

  const runSearch = async () => {
    if (!query.trim() || !channel.adapter?.search) return;
    setLoading(true);
    setError(null);
    setResults(null);
    try {
      const res = await channel.adapter.search(query.trim());
      setResults(res.data.data ?? []);
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || "Search failed");
    } finally {
      setLoading(false);
    }
  };

  const handlePick = (r: { id: string; name: string }) => {
    onPick(r.id);
    setPickedName(r.name);
    setResults(null);
  };

  return (
    <div className="pb-1 border-b border-slate-100 dark:border-slate-700 space-y-2">
      <label className={labelCls}>Search by name (optional — fills {channel.idLabel} below)</label>
      <div className="flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); runSearch(); } }}
          placeholder={`e.g. hotel name in ${channel.label}`}
          className={inputCls}
        />
        <button
          type="button"
          onClick={runSearch}
          disabled={loading || !query.trim()}
          className="shrink-0 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600 transition disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
        </button>
      </div>

      {error && <p className="text-xs text-red-500">{error}</p>}

      {pickedName && !results && (
        <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Selected: {pickedName}</p>
      )}

      {results && (
        <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-100 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700">
          {results.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500 p-3 text-center">No results found</p>
          ) : (
            results.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => handlePick(r)}
                className="w-full flex items-start gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" />
                <span>
                  <span className="block font-medium text-slate-800 dark:text-slate-100">{r.name}</span>
                  {r.subtitle && <span className="block text-slate-400 dark:text-slate-500">{r.subtitle}</span>}
                  <span className="block text-slate-300 dark:text-slate-600 font-mono">ID: {r.id}</span>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ── Dynamic Add/Edit form, generated from the channel's field config ──────
export function ChannelPropertyModal({
  title, channel, initial, currentUsernameMasked, onSubmit, onClose, isSubmitting,
}: {
  title: string;
  channel: ChannelDef;
  initial: Record<string, string>;
  currentUsernameMasked?: string;
  onSubmit: (form: Record<string, string>) => void;
  onClose: () => void;
  isSubmitting: boolean;
}) {
  const emptyExtra = Object.fromEntries(channel.extraFields.map((f) => [f.key, ""]));
  const [form, setForm] = useState<Record<string, string>>({ [channel.idField]: "", ...emptyExtra, ...initial });
  const [touched, setTouched] = useState(false);

  const errors: Record<string, string> = {};
  if (!form[channel.idField]?.trim()) errors[channel.idField] = `${channel.idLabel} is required`;
  const hasUser = channel.extraFields.some((f) => f.key === "username");
  const hasPass = channel.extraFields.some((f) => f.key === "password");
  if (hasUser && hasPass) {
    if (form.username?.trim() && !form.password?.trim()) errors.password = "Password is required when setting a username";
    if (form.password?.trim() && !form.username?.trim()) errors.username = "Username is required when setting a password";
  }
  const isValid = Object.keys(errors).length === 0;

  const handleSubmit = () => { setTouched(true); if (isValid) onSubmit(form); };

  return (
    <Modal title={title} onClose={onClose}>
      {channel.adapter?.search && (
        <LocationSearchPicker
          channel={channel}
          onPick={(id) => setForm((f) => ({ ...f, [channel.idField]: id }))}
        />
      )}

      <div>
        <label className={labelCls}>{channel.idLabel}</label>
        <input
          type="text"
          value={form[channel.idField] ?? ""}
          onChange={(e) => setForm((f) => ({ ...f, [channel.idField]: e.target.value }))}
          className={inputCls}
        />
        {touched && errors[channel.idField] && <p className="text-xs text-red-500 mt-1">{errors[channel.idField]}</p>}
      </div>

      {channel.extraFields.length > 0 && (
        <div className="pt-1 border-t border-slate-100 dark:border-slate-700 space-y-4">
          {currentUsernameMasked && (
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-3">Currently using: <span className="font-mono">{currentUsernameMasked}</span></p>
          )}
          {channel.extraFields.map((f) => (
            <div key={f.key}>
              <label className={labelCls}>{f.label}</label>
              <input
                type={f.type}
                value={form[f.key] ?? ""}
                placeholder={f.placeholder}
                onChange={(e) => setForm((cur) => ({ ...cur, [f.key]: e.target.value }))}
                className={inputCls}
              />
              {touched && errors[f.key] && <p className="text-xs text-red-500 mt-1">{errors[f.key]}</p>}
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-3 pt-2">
        <button onClick={handleSubmit} disabled={isSubmitting} className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-50">
          {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null} {isSubmitting ? "Saving…" : "Save"}
        </button>
        <button onClick={onClose} disabled={isSubmitting} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition disabled:opacity-50">Cancel</button>
      </div>
    </Modal>
  );
}

// ── Logs tab (per-connection sync history — real fields only, no fabricated request/response payloads) ──
export function ChannelLogsModal({ channel, connection, logs, isLoading, onClose }: { channel: ChannelDef; connection: Connection; logs: any[]; isLoading: boolean; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const filtered = logs.filter((l) =>
    (statusFilter === "all" || l.status === statusFilter) &&
    (!search || JSON.stringify(l).toLowerCase().includes(search.toLowerCase())),
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl w-full max-w-3xl shadow-2xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-700 sticky top-0 bg-white dark:bg-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">{channel.label} — Sync Logs · {connection.propertyName || connectionListId(connection)}</h3>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700 transition"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search logs…" className={`${inputCls} pl-9`} />
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
              <option value="all">All Statuses</option>
              <option value="SUCCESS">Success</option>
              <option value="FAILED">Failed</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="PARTIAL">Partial</option>
            </select>
          </div>
          <div className="rounded-2xl border border-slate-100 dark:border-slate-700 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-900 text-xs text-slate-500 dark:text-slate-400 uppercase">
                  <tr>
                    <th className="text-left px-4 py-2.5">Date</th>
                    <th className="text-left px-4 py-2.5">Channel</th>
                    <th className="text-left px-4 py-2.5">Request</th>
                    <th className="text-left px-4 py-2.5">Response</th>
                    <th className="text-left px-4 py-2.5">Status</th>
                    <th className="text-left px-4 py-2.5">Exec. Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {isLoading ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">Loading…</td></tr>
                  ) : filtered.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">No logs found</td></tr>
                  ) : (
                    filtered.map((l) => {
                      const execMs = l.completedAt ? new Date(l.completedAt).getTime() - new Date(l.startedAt).getTime() : null;
                      return (
                        <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                          <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">{new Date(l.startedAt).toLocaleString()}</td>
                          <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">{channel.label}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">Sync ({l.triggeredBy})</td>
                          <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">{l.status === "FAILED" ? (l.errorMessage || "Failed") : `${l.newReviews} new / ${l.reviewsFetched} fetched`}</td>
                          <td className="px-4 py-2.5">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${l.status === "SUCCESS" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" : l.status === "FAILED" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"}`}>{l.status}</span>
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">{execMs !== null ? `${(execMs / 1000).toFixed(1)}s` : "-"}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
