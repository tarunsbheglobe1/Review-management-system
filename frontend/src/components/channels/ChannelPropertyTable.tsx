"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, PlugZap, RefreshCw, Loader2, Pencil, Power, FileText, Trash2, Wifi, WifiOff, Save, ShieldCheck, CheckCircle2, XCircle } from "lucide-react";
import { ChannelDef } from "@/lib/channelRegistry";
import { superAdminGoogleApi, superAdminApi } from "@/lib/api";
import { PlaceSearch } from "@/components/superadmin/PlaceSearch";
import {
  Connection, Status, connectionListId, statusOf, StatusBadge, Modal,
  ChannelPropertyModal, ChannelLogsModal,
} from "./shared";

interface GoogleConnection {
  businessId: string;
  businessName: string;
  placeId: string | null;
  isConnected: boolean;
  accountName: string | null;
  locationName: string | null;
  updatedAt: string | null;
}

// Setting a tenant's Google Place ID (search or paste) — this is the one
// real "add a property" action Super Admin has for Google here. The actual
// review sync connection is still real per-tenant OAuth (the tenant's own
// Google login, see Settings → Google Integration) — Place ID just tells the
// platform *which* Google listing that OAuth connection should match/sync,
// same field the Tenant detail page's "Set Place ID" already edits.
function AddGooglePlaceModal({
  tenantId, tenants, onClose, onSaved,
}: {
  tenantId?: string | null;
  tenants?: { id: string; name: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [selectedTenantId, setSelectedTenantId] = useState(tenantId || "");
  const [manualId, setManualId] = useState("");

  const mutation = useMutation({
    mutationFn: (placeId: string) => superAdminApi.updateTenant(selectedTenantId, { placeId }),
    onSuccess: () => { onSaved(); toast.success("Google Place ID saved"); },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to save Place ID"),
  });

  if (!selectedTenantId) {
    return (
      <Modal title="Add Google Property" onClose={onClose}>
        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Property</label>
          <select
            autoFocus
            value={selectedTenantId}
            onChange={(e) => setSelectedTenantId(e.target.value)}
            className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            <option value="">Select a property…</option>
            {(tenants ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div className="flex justify-end pt-2">
          <button onClick={onClose} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">Cancel</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Add Google Property" onClose={onClose}>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Search for the property on Google to set its listing, or paste a Place ID directly. This is what the tenant's Google review sync and "write a review" link use.
      </p>
      <div>
        <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Search on Google</label>
        <PlaceSearch autoFocus onSelect={(d) => d.placeId && mutation.mutate(d.placeId)} />
      </div>
      <div className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500">
        <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" /> or paste Place ID manually <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
      </div>
      <div className="flex items-center gap-2">
        <input
          value={manualId}
          onChange={(e) => setManualId(e.target.value)}
          placeholder="ChIJ..."
          className="flex-1 px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-violet-500/40"
        />
        <button
          onClick={() => manualId.trim() && mutation.mutate(manualId.trim())}
          disabled={mutation.isPending || !manualId.trim()}
          className="shrink-0 flex items-center gap-2 px-4 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-40"
        >
          {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save
        </button>
      </div>
    </Modal>
  );
}

// Google connects per-tenant via real OAuth (the tenant's own Google login)
// — there's no create/enable/disable action a Super Admin can take on the
// connection itself. Place ID (which listing to match/sync) is settable
// here though, via Add Property below.
function GoogleConnectionsTable({ tenantId, tenants }: { tenantId?: string | null; tenants?: { id: string; name: string }[] }) {
  const qc = useQueryClient();
  const queryKey = ["sa-google-connections"];
  const [showAdd, setShowAdd] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => superAdminGoogleApi.getConnections().then((r) => r.data.data as GoogleConnection[]),
    refetchInterval: 30_000,
  });
  const rows = tenantId ? (data ?? []).filter((r) => r.businessId === tenantId) : (data ?? []);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-xs text-slate-500 dark:text-slate-400 flex-1">
          Google connects per-tenant through the tenant's own Google account (real OAuth login) — Super Admin can't complete that connection on a tenant's behalf. Add Property below sets which Google listing (Place ID) that connection should match.
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg transition flex-shrink-0 ml-4"
        >
          <Plus className="w-3.5 h-3.5" /> Add Property
        </button>
      </div>
      <div className="rounded-2xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-white/50 dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400 uppercase">
              <tr>
                <th className="text-left px-4 py-3">Tenant</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-left px-4 py-3">Place ID</th>
                <th className="text-left px-4 py-3">Google Account</th>
                <th className="text-left px-4 py-3">Location</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white dark:divide-slate-800">
              {isLoading ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">Loading…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">No tenants found</td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.businessId} className="hover:bg-white/40 dark:hover:bg-slate-800/40 transition">
                    <td className="px-4 py-3 text-slate-900 dark:text-white font-medium">{r.businessName}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${r.isConnected ? "bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"}`}>
                        {r.isConnected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                        {r.isConnected ? "Connected" : "Not Connected"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300 font-mono text-xs">{r.placeId || "-"}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.accountName || "-"}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.locationName || "-"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && (
        <AddGooglePlaceModal
          tenantId={tenantId}
          tenants={tenants}
          onClose={() => setShowAdd(false)}
          onSaved={() => { qc.invalidateQueries({ queryKey }); setShowAdd(false); }}
        />
      )}
    </div>
  );
}

// Property table + Add/Edit/Delete/Test/Sync/Logs for a channel.
// Used by the dedicated per-channel page (Channel Dashboard drill-down) and
// the Property Dashboard's "Manage" link. `tenantId: null` shows every
// tenant's connections for this channel at once (with a Tenant column) — Add
// Property still works in that mode, it just asks which property first
// (see `addTenantId`) since there's no tenant already fixed by context.
export function ChannelPropertyTable({ channel, tenantId, tenants }: { channel: ChannelDef; tenantId: string | null; tenants?: { id: string; name: string }[] }) {
  const qc = useQueryClient();
  const adapter = channel.adapter;
  const [showAdd, setShowAdd] = useState(false);
  const [addTenantId, setAddTenantId] = useState(""); // only asked for when tenantId prop is null
  const [editTarget, setEditTarget] = useState<Connection | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Connection | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [logsFor, setLogsFor] = useState<Connection | null>(null);
  const [certResult, setCertResult] = useState<{ connection: Connection; data: any } | null>(null);

  const queryKey = ["sa-channel-connections", channel.key];

  const { data: connections, isLoading } = useQuery({
    queryKey,
    queryFn: () => adapter!.getConnections().then((r) => r.data.data as Connection[]),
    enabled: !!adapter,
    refetchInterval: 30_000,
  });

  const tenantConnections = tenantId ? (connections ?? []).filter((c) => c.businessId === tenantId) : (connections ?? []);
  const invalidate = () => qc.invalidateQueries({ queryKey });

  const testMutation = useMutation({
    mutationFn: (id: string) => adapter!.testConnection(id),
    onSuccess: (res) => toast[res.data.success ? "success" : "error"](res.data.message || (res.data.success ? "Connection OK" : "Connection failed")),
    onError: (err: any) => toast.error(err?.response?.data?.error || "Test connection failed"),
  });

  const forceSyncMutation = useMutation({
    mutationFn: (id: string) => adapter!.forceSync(id),
    onMutate: (id) => setSyncingId(id),
    onSuccess: () => { invalidate(); toast.info("Sync queued — check Logs for progress and results."); },
    onError: (err: any) => toast.error(err?.response?.data?.error || "Failed to queue sync"),
    onSettled: (_d, _e, id) => setTimeout(() => setSyncingId((s) => (s === id ? null : s)), 8000),
  });

  const certMutation = useMutation({
    mutationFn: (c: Connection) => adapter!.certificationCheck!(c.id).then((res) => ({ connection: c, data: res.data.data })),
    onSuccess: (result) => setCertResult(result),
    onError: (err: any) => toast.error(err?.response?.data?.error || "Certification check failed"),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => (enabled ? adapter!.enable(id) : adapter!.disable(id)),
    onSuccess: () => { invalidate(); toast.success("Updated"); },
    onError: (err: any) => toast.error(err?.response?.data?.error || "Failed to update"),
  });

  const createMutation = useMutation({
    mutationFn: (form: Record<string, string>) => {
      const { [channel.idField]: idValue, ...extra } = form;
      const payload: Record<string, unknown> = { tenantId: tenantId ?? addTenantId, [channel.idField]: idValue };
      for (const f of channel.extraFields) if (extra[f.key]?.trim()) payload[f.key] = extra[f.key].trim();
      return adapter!.createProperty(payload);
    },
    onSuccess: (res) => {
      invalidate();
      setShowAdd(false);
      setAddTenantId("");
      const healthy = res.data.property?.healthStatus !== "error";
      toast[healthy ? "success" : "error"](res.data.message || "Property added");
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || e?.response?.data?.message || "Failed to add property"),
  });

  const editMutation = useMutation({
    mutationFn: (form: Record<string, string>) => {
      const { [channel.idField]: idValue, ...extra } = form;
      const payload: Record<string, unknown> = { [channel.idField]: idValue };
      for (const f of channel.extraFields) if (extra[f.key]?.trim()) payload[f.key] = extra[f.key].trim();
      return adapter!.updateProperty(editTarget!.id, payload);
    },
    onSuccess: () => { invalidate(); setEditTarget(null); toast.success("Property updated"); },
    onError: (e: any) => toast.error(e?.response?.data?.error || e?.response?.data?.message || "Failed to update property"),
  });

  const deleteMutation = useMutation({
    mutationFn: () => adapter!.deleteProperty(deleteTarget!.id),
    onSuccess: () => { invalidate(); setDeleteTarget(null); toast.success("Property disconnected"); },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to disconnect"),
  });

  const { data: logsData, isLoading: logsLoading } = useQuery({
    queryKey: ["sa-channel-logs", channel.key, logsFor?.id],
    queryFn: () => adapter!.getLogs(logsFor!.id).then((r) => r.data.data as any[]),
    enabled: !!logsFor && !!adapter,
    refetchInterval: (q) => (q.state.data?.some((l: any) => l.status === "IN_PROGRESS") ? 3000 : false),
  });

  if (channel.mode === "comingSoon") {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-sm text-slate-500 dark:text-slate-400">
        <p className="font-medium text-slate-700 dark:text-slate-200 mb-1">{channel.label} isn't available yet.</p>
        <p>{channel.note || "This channel has no backend integration module yet."}</p>
      </div>
    );
  }

  if (channel.mode === "oauth") {
    return channel.key === "google" ? <GoogleConnectionsTable tenantId={tenantId} tenants={tenants} /> : (
      <div className="rounded-2xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-6 text-sm text-slate-600 dark:text-slate-300">
        <p className="font-medium text-slate-900 dark:text-white mb-1">{channel.label}</p>
        <p>{channel.note}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
          {tenantId ? `Property Mapping — ${channel.label}` : `All ${channel.label} Properties — Every Tenant`}
        </h2>
        <button
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg transition"
        >
          <Plus className="w-3.5 h-3.5" /> Add Property
        </button>
      </div>

      {channel.note && (
        <p className="text-xs text-slate-400 dark:text-slate-500 -mt-2">{channel.note}</p>
      )}

      <div className="rounded-2xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-white/50 dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400 uppercase">
              <tr>
                {!tenantId && <th className="text-left px-4 py-3">Tenant</th>}
                <th className="text-left px-4 py-3">OTA {channel.idLabel}</th>
                <th className="text-left px-4 py-3">Property Name</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-left px-4 py-3">Reviews</th>
                <th className="text-left px-4 py-3">Last Sync</th>
                <th className="text-left px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white dark:divide-slate-800">
              {isLoading ? (
                <tr><td colSpan={tenantId ? 6 : 7} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">Loading…</td></tr>
              ) : tenantConnections.length === 0 ? (
                <tr><td colSpan={tenantId ? 6 : 7} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">No {channel.label} properties connected {tenantId ? "for this tenant" : ""} yet</td></tr>
              ) : (
                tenantConnections.map((c) => (
                  <tr key={c.id} className="hover:bg-white/40 dark:hover:bg-slate-800/40 transition">
                    {!tenantId && <td className="px-4 py-3 text-slate-900 dark:text-white font-medium">{c.businessName}</td>}
                    <td className="px-4 py-3 text-slate-900 dark:text-white font-mono text-xs">{connectionListId(c)}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{c.propertyName || "-"}</td>
                    <td className="px-4 py-3"><StatusBadge status={statusOf([c])} /></td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{c.reviewCount}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{c.lastSyncAt ? new Date(c.lastSyncAt).toLocaleString() : "Never"}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <button title="Test connection" onClick={() => testMutation.mutate(c.id)} disabled={testMutation.isPending} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"><PlugZap className="w-3.5 h-3.5" /></button>
                        <button title="Sync now" onClick={() => forceSyncMutation.mutate(c.id)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">
                          {syncingId === c.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                        </button>
                        <button title="Edit" onClick={() => setEditTarget(c)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"><Pencil className="w-3.5 h-3.5" /></button>
                        <button title={c.apiEnabled ? "Deactivate" : "Activate"} onClick={() => toggleMutation.mutate({ id: c.id, enabled: !c.apiEnabled })} className={`p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition ${c.apiEnabled ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500 dark:text-slate-400"} hover:text-slate-900 dark:hover:text-white`}><Power className="w-3.5 h-3.5" /></button>
                        {adapter?.certificationCheck && (
                          <button title="Run Airbnb certification check" onClick={() => certMutation.mutate(c)} disabled={certMutation.isPending} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">
                            {certMutation.isPending && certMutation.variables?.id === c.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                          </button>
                        )}
                        <button title="Logs" onClick={() => setLogsFor(c)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"><FileText className="w-3.5 h-3.5" /></button>
                        <button title="Disconnect" onClick={() => setDeleteTarget(c)} className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && !tenantId && !addTenantId && (
        <Modal title={`Add ${channel.label} Property`} onClose={() => setShowAdd(false)}>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Property</label>
            <select
              autoFocus
              value={addTenantId}
              onChange={(e) => setAddTenantId(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            >
              <option value="">Select a property…</option>
              {(tenants ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-2">Choosing a property opens the {channel.label} fields next.</p>
          </div>
          <div className="flex justify-end pt-2">
            <button onClick={() => setShowAdd(false)} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">Cancel</button>
          </div>
        </Modal>
      )}

      {showAdd && (tenantId || addTenantId) && (
        <ChannelPropertyModal
          title={`Add ${channel.label} Property`}
          channel={channel}
          initial={{}}
          onSubmit={(form) => createMutation.mutate(form)}
          onClose={() => { setShowAdd(false); setAddTenantId(""); }}
          isSubmitting={createMutation.isPending}
        />
      )}

      {editTarget && (
        <ChannelPropertyModal
          title={`Edit ${channel.label} Property`}
          channel={channel}
          initial={{
            [channel.idField]: connectionListId(editTarget),
            // Prefill non-secret extra fields (e.g. TripAdvisor's Review URL)
            // with their current value — password/username fields stay blank
            // on purpose (mask-and-keep pattern, matches currentUsernameMasked below).
            ...Object.fromEntries(
              channel.extraFields
                .filter((f) => f.type !== "password" && f.key !== "username")
                .map((f) => [f.key, String((editTarget as any)[f.key] ?? "")]),
            ),
          }}
          currentUsernameMasked={editTarget.usernameMasked}
          onSubmit={(form) => editMutation.mutate(form)}
          onClose={() => setEditTarget(null)}
          isSubmitting={editMutation.isPending}
        />
      )}

      {deleteTarget && (
        <Modal title="Disconnect Property" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Are you sure you want to disconnect <span className="font-semibold text-slate-900 dark:text-white">{deleteTarget.propertyName || connectionListId(deleteTarget)}</span> from {channel.label}?
            This stops synchronization but preserves historical reviews.
          </p>
          <div className="flex gap-3 pt-2">
            <button onClick={() => deleteMutation.mutate()} disabled={deleteMutation.isPending} className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-50">
              {deleteMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Disconnect
            </button>
            <button onClick={() => setDeleteTarget(null)} disabled={deleteMutation.isPending} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition disabled:opacity-50">Cancel</button>
          </div>
        </Modal>
      )}

      {logsFor && (
        <ChannelLogsModal
          channel={channel}
          connection={logsFor}
          logs={logsData ?? []}
          isLoading={logsLoading}
          onClose={() => setLogsFor(null)}
        />
      )}

      {certResult && (
        <Modal title="Airbnb Reviews API Certification Check" onClose={() => setCertResult(null)}>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            Runs Airbnb's two "Get Reviews" certification test cases against {certResult.connection.propertyName || connectionListId(certResult.connection)} using its real credentials.
          </p>
          {[
            { key: "getReviews", label: "Test case 1 — GET listing_reviews (reviewer_role=host, include_hidden=true)" },
            { key: "ratingStats", label: "Test case 2 — GET rating_stats" },
          ].map(({ key, label }) => {
            const r = certResult.data?.[key];
            if (!r) return null;
            return (
              <div key={key} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                  {r.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" /> : <XCircle className="w-4 h-4 text-red-500 flex-shrink-0" />}
                  {label}
                </div>
                <p className={`text-xs ${r.ok ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"}`}>{r.message}</p>
                {r.sample && (
                  <pre className="text-[10px] bg-slate-100 dark:bg-slate-800 rounded-lg p-2 overflow-x-auto max-h-40 overflow-y-auto text-slate-600 dark:text-slate-300">
                    {JSON.stringify(r.sample, null, 2)}
                  </pre>
                )}
              </div>
            );
          })}
          <div className="flex justify-end pt-2">
            <button onClick={() => setCertResult(null)} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">Close</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export type { Status };
