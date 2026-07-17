"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Plus, Power, ExternalLink, Search, ChevronRight, Wifi, WifiOff, Save, Loader2 } from "lucide-react";
import { ChannelDef, channelByKey } from "@/lib/channelRegistry";
import { superAdminGoogleApi, superAdminApi } from "@/lib/api";
import { PlaceSearch } from "@/components/superadmin/PlaceSearch";
import { Connection, Modal, ChannelPropertyModal, StatusBadge, statusOf, connectionListId } from "./shared";

interface Tenant { id: string; name: string; }

interface GoogleConnection {
  businessId: string;
  isConnected: boolean;
  placeId: string | null;
  accountName: string | null;
  locationName: string | null;
}

// Google connects per-tenant via real OAuth, not a Tenant+ID form — no
// enable/disable toggle here (there's nothing for a Super Admin to flip),
// just visibility into whether this tenant is connected, plus a link to the
// full read-only list for more detail.
function GoogleStatusCard({ tenantId }: { tenantId: string }) {
  const { data } = useQuery({
    queryKey: ["sa-google-connections"],
    queryFn: () => superAdminGoogleApi.getConnections().then((r) => r.data.data as GoogleConnection[]),
    refetchInterval: 30_000,
  });
  const row = (data ?? []).find((r) => r.businessId === tenantId);
  const connected = row?.isConnected ?? false;

  // Only shown once actually connected — matches the other channel cards
  // below, which only render for channels this property has a real
  // connection for. Adding one (search/paste a Place ID) happens via
  // Channels → Channel Dashboard → Google → Add Property.
  if (!connected) return null;

  return (
    <div className="rounded-2xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg">🅶</span>
          <span className="text-sm font-semibold text-slate-900 dark:text-white">Google</span>
        </div>
        <Link
          href="/superadmin/channels/google"
          className="inline-flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 transition"
          title="Full read-only connection list"
        >
          Manage <ExternalLink className="w-3 h-3" />
        </Link>
      </div>

      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700">
        <div className="min-w-0">
          <p className="text-xs text-slate-700 dark:text-slate-200 truncate">{row?.accountName || row?.locationName || (connected ? "Connected" : "Not connected")}</p>
          {row?.placeId && <p className="text-[11px] text-slate-400 dark:text-slate-500 font-mono truncate">{row.placeId}</p>}
        </div>
        <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full flex-shrink-0 ${connected ? "bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400" : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400"}`}>
          {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
          {connected ? "Connected" : "Not Connected"}
        </span>
      </div>
      <p className="text-[11px] text-slate-400 dark:text-slate-500">Connected by the tenant via OAuth — not something a Super Admin can toggle here.</p>
    </div>
  );
}

// Google isn't a Tenant+ID form like the OTA channels — it needs a Place ID
// (search or paste), same field/flow as ChannelPropertyTable's version, just
// with the tenant already fixed since this modal always opens from within a
// single property's screen here.
function AddGooglePlaceModal({ tenantId, onClose, onSaved }: { tenantId: string; onClose: () => void; onSaved: () => void }) {
  const [manualId, setManualId] = useState("");

  const mutation = useMutation({
    mutationFn: (placeId: string) => superAdminApi.updateTenant(tenantId, { placeId }),
    onSuccess: () => { onSaved(); toast.success("Google Place ID saved"); },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to save Place ID"),
  });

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

// Step 1: pick a channel from a dropdown (every OTA plus Google). Step 2:
// Google gets its Place ID search/paste form; every OTA gets its real Add
// form (idField + extraFields) — reuses the exact same modal the Channel
// Dashboard's "Add Property" uses, just entered from the property side with
// the tenant already fixed.
function AddChannelModal({
  tenantId, availableChannels, presetChannelKey, onClose, onCreated,
}: {
  tenantId: string;
  availableChannels: ChannelDef[];
  presetChannelKey?: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [channelKey, setChannelKey] = useState(presetChannelKey ?? "");
  const channel = channelByKey(channelKey);

  const createMutation = useMutation({
    mutationFn: (form: Record<string, string>) => {
      const { [channel!.idField]: idValue, ...extra } = form;
      const payload: Record<string, unknown> = { tenantId, [channel!.idField]: idValue };
      for (const f of channel!.extraFields) if (extra[f.key]?.trim()) payload[f.key] = extra[f.key].trim();
      return channel!.adapter!.createProperty(payload);
    },
    onSuccess: (res) => {
      onCreated();
      const healthy = res.data.property?.healthStatus !== "error";
      toast[healthy ? "success" : "error"](res.data.message || "Property added");
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || e?.response?.data?.message || "Failed to add property"),
  });

  if (channelKey === "google") {
    return <AddGooglePlaceModal tenantId={tenantId} onClose={onClose} onSaved={onCreated} />;
  }

  if (!channel) {
    return (
      <Modal title="Add New Channel" onClose={onClose}>
        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Channel</label>
          <select
            autoFocus
            value={channelKey}
            onChange={(e) => setChannelKey(e.target.value)}
            className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            <option value="">Select a channel…</option>
            <option value="google">🅶 Google</option>
            {availableChannels.map((c) => <option key={c.key} value={c.key}>{c.logo} {c.label}</option>)}
          </select>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-2">Choosing a channel opens its required fields next.</p>
        </div>
        <div className="flex justify-end pt-2">
          <button onClick={onClose} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">Cancel</button>
        </div>
      </Modal>
    );
  }

  return (
    <ChannelPropertyModal
      title={`Add ${channel.label} Property`}
      channel={channel}
      initial={{}}
      onSubmit={(form) => createMutation.mutate(form)}
      onClose={onClose}
      isSubmitting={createMutation.isPending}
    />
  );
}

function ChannelConnectionCard({ channel, connections, tenantId, onConnectClick }: {
  channel: ChannelDef;
  connections: Connection[];
  tenantId: string;
  onConnectClick: () => void;
}) {
  const qc = useQueryClient();
  const queryKey = ["sa-channel-connections", channel.key];

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => (enabled ? channel.adapter!.enable(id) : channel.adapter!.disable(id)),
    onSuccess: () => { qc.invalidateQueries({ queryKey }); toast.success("Updated"); },
    onError: (err: any) => toast.error(err?.response?.data?.error || "Failed to update"),
  });

  return (
    <div className="rounded-2xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg">{channel.logo}</span>
          <span className="text-sm font-semibold text-slate-900 dark:text-white">{channel.label}</span>
        </div>
        <Link
          href={`/superadmin/channels/${channel.key}?tenantId=${tenantId}`}
          className="inline-flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 transition"
          title="Full management (test, sync, logs, edit)"
        >
          Manage <ExternalLink className="w-3 h-3" />
        </Link>
      </div>

      {connections.length === 0 ? (
        <button
          onClick={onConnectClick}
          className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 text-xs font-medium text-slate-500 dark:text-slate-400 hover:border-red-400 hover:text-red-600 dark:hover:text-red-400 transition"
        >
          <Plus className="w-3.5 h-3.5" /> Not connected — connect now
        </button>
      ) : (
        <div className="space-y-2">
          {connections.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700">
              <div className="min-w-0">
                <p className="text-xs font-mono text-slate-700 dark:text-slate-200 truncate">{connectionListId(c)}</p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">{c.propertyName || "-"}</p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <StatusBadge status={statusOf([c])} />
                <button
                  title={c.apiEnabled ? "Deactivate" : "Activate"}
                  onClick={() => toggleMutation.mutate({ id: c.id, enabled: !c.apiEnabled })}
                  disabled={toggleMutation.isPending}
                  className={`relative w-9 h-5 rounded-full transition-colors flex-shrink-0 ${c.apiEnabled ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"} disabled:opacity-50`}
                >
                  <div className="absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all" style={{ left: c.apiEnabled ? "18px" : "2px" }} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Only shows channels this property actually has a connection for — no
// "not connected" placeholder cards cluttering the screen. Add New Channel
// (above) is the single way to connect a new one.
function ConnectedChannelsGrid({
  tenantId, adapterChannels, connectionsByChannel, onConnectClick,
}: {
  tenantId: string;
  adapterChannels: ChannelDef[];
  connectionsByChannel: Record<string, Connection[]>;
  onConnectClick: (channelKey: string) => void;
}) {
  const { data: googleConnections } = useQuery({
    queryKey: ["sa-google-connections"],
    queryFn: () => superAdminGoogleApi.getConnections().then((r) => r.data.data as GoogleConnection[]),
    refetchInterval: 30_000,
  });
  const googleConnected = googleConnections?.some((r) => r.businessId === tenantId && r.isConnected) ?? false;

  const connectedChannels = adapterChannels
    .map((c) => ({ channel: c, connections: (connectionsByChannel[c.key] ?? []).filter((x) => x.businessId === tenantId) }))
    .filter((x) => x.connections.length > 0);
  const hasAnyConnected = googleConnected || connectedChannels.length > 0;

  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
      <GoogleStatusCard tenantId={tenantId} />
      {connectedChannels.map(({ channel: c, connections }) => (
        <ChannelConnectionCard
          key={c.key}
          channel={c}
          connections={connections}
          tenantId={tenantId}
          onConnectClick={() => onConnectClick(c.key)}
        />
      ))}
      {!hasAnyConnected && (
        <div className="sm:col-span-2 lg:col-span-3 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-8 text-center text-sm text-slate-400 dark:text-slate-500">
          No channels connected yet for this property. Use Add New Channel above to connect one.
        </div>
      )}
    </div>
  );
}

// Property-centric view: pick a tenant, see every channel's connection
// status for it in one screen, with an activate/deactivate toggle per
// connection and a single "Add New Channel" entry point (OTA dropdown ->
// that channel's real required fields).
export function PropertyDashboard({
  tenants, tenantsLoading, adapterChannels, connectionsByChannel, isLoadingAny, tenantId, onSelectTenant,
}: {
  tenants: Tenant[];
  tenantsLoading: boolean;
  adapterChannels: ChannelDef[];
  connectionsByChannel: Record<string, Connection[]>;
  isLoadingAny: boolean;
  tenantId: string;
  onSelectTenant: (id: string) => void;
}) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [presetChannelKey, setPresetChannelKey] = useState<string | undefined>(undefined);

  const selectedTenant = tenants.find((t) => t.id === tenantId);

  const handleAdded = () => {
    setShowAdd(false);
    // Whichever channel was just added (OTA or Google, possibly picked from
    // the modal's own dropdown rather than a card's "connect now") — refresh
    // both possible data sources rather than guessing which one applies.
    qc.invalidateQueries({ queryKey: ["sa-channel-connections"] });
    qc.invalidateQueries({ queryKey: ["sa-google-connections"] });
  };

  const channelCountFor = (tid: string) =>
    adapterChannels.filter((c) => (connectionsByChannel[c.key] ?? []).some((x) => x.businessId === tid && x.apiEnabled)).length;

  if (!tenantId) {
    const filtered = tenants.filter((t) => !search || t.name.toLowerCase().includes(search.toLowerCase()));
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Property Dashboard</h2>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter properties…"
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white" />
          </div>
        </div>
        <p className="text-xs text-slate-400 dark:text-slate-500 -mt-1">Every tenant property. Click one to see and manage all its connected channels.</p>
        <div className="rounded-2xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-white/50 dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400 uppercase">
                <tr>
                  <th className="text-left px-4 py-3">Property</th>
                  <th className="text-left px-4 py-3">Channels Active</th>
                  <th className="text-left px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white dark:divide-slate-800">
                {tenantsLoading || isLoadingAny ? (
                  <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">Loading…</td></tr>
                ) : filtered.length === 0 ? (
                  <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">No properties found</td></tr>
                ) : (
                  filtered.map((t) => (
                    <tr key={t.id} onClick={() => onSelectTenant(t.id)} className="hover:bg-white/40 dark:hover:bg-slate-800/40 transition cursor-pointer">
                      <td className="px-4 py-3 text-slate-900 dark:text-white font-medium">{t.name}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{channelCountFor(t.id)} / {adapterChannels.length} active</td>
                      <td className="px-4 py-3">
                        <button
                          onClick={(e) => { e.stopPropagation(); onSelectTenant(t.id); }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
                        >
                          View Channels <ChevronRight className="w-3 h-3" />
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
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <button
            onClick={() => onSelectTenant("")}
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Properties
          </button>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{selectedTenant?.name ?? "Property"} — Connected Channels</h2>
        </div>
        <button
          onClick={() => { setPresetChannelKey(undefined); setShowAdd(true); }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg transition"
        >
          <Plus className="w-3.5 h-3.5" /> Add New Channel
        </button>
      </div>

      <ConnectedChannelsGrid
        tenantId={tenantId}
        adapterChannels={adapterChannels}
        connectionsByChannel={connectionsByChannel}
        onConnectClick={(channelKey) => { setPresetChannelKey(channelKey); setShowAdd(true); }}
      />

      {showAdd && (
        <AddChannelModal
          tenantId={tenantId}
          availableChannels={adapterChannels}
          presetChannelKey={presetChannelKey}
          onClose={() => setShowAdd(false)}
          onCreated={handleAdded}
        />
      )}
    </div>
  );
}
