"use client";

import { useState, Fragment } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Globe2, RefreshCw, PlugZap, Power, KeyRound, FileText, Loader2, CheckCircle2, XCircle,
  AlertCircle, Building2, Star, Search, History, Plus, X, Pencil, Trash2, Clock,
} from "lucide-react";
import { superAdminApi, superAdminBookingApi } from "@/lib/api";

interface Connection {
  id: string;
  businessId: string;
  businessName: string;
  businessSlug: string;
  hotelId: string;
  bookingHotelId: string;
  propertyName: string | null;
  usernameMasked: string;
  environment: string;
  apiEnabled: boolean;
  autoSyncEnabled: boolean;
  syncIntervalMinutes: number;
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
  const [showAddProperty, setShowAddProperty] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2"><Globe2 className="w-6 h-6" /> Booking.com Integration Console</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Every tenant's connections, properties, and reviews — full cross-tenant visibility</p>
        </div>
        <button
          onClick={() => { setTab("connections"); setShowAddProperty(true); }}
          className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-red-600 hover:bg-red-700 text-white rounded-xl transition shadow shrink-0"
        >
          <Plus className="w-4 h-4" /> Add Property
        </button>
      </div>

      <div className="flex gap-1 border-b border-white dark:border-slate-800">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition ${
                tab === t.key ? "border-red-500 text-slate-900 dark:text-white" : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              }`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === "connections" && <ConnectionsTab showAddProperty={showAddProperty} onCloseAddProperty={() => setShowAddProperty(false)} />}
      {tab === "properties" && <PropertiesTab />}
      {tab === "reviews" && <ReviewsTab />}
    </div>
  );
}

// ── Add/Edit "Booking.com Property" shared form ───────────────────────────────

interface PropertyFormData {
  tenantId: string;
  hotelId: string;
  username: string;
  password: string;
}

const EMPTY_PROPERTY_FORM: PropertyFormData = { tenantId: "", hotelId: "", username: "", password: "" };

const inputCls = "w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-500/40 focus:border-red-500/50 transition disabled:opacity-50 disabled:cursor-not-allowed";
const labelCls = "block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-xs text-red-500 mt-1">{message}</p>;
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl w-full max-w-md shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-700">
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

function validatePropertyForm(form: PropertyFormData): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!form.tenantId) errors.tenantId = "Tenant is required";
  if (!form.hotelId.trim()) errors.hotelId = "Hotel ID is required";
  else if (!/^\d+$/.test(form.hotelId.trim())) errors.hotelId = "Hotel ID must be numeric";
  // The stored username is display-only — auth always reads the encrypted
  // blob, which is only rebuilt when both fields arrive together. Partial
  // submission would silently desync the two.
  if (form.username.trim() && !form.password.trim()) errors.password = "Password is required when setting a username";
  if (form.password.trim() && !form.username.trim()) errors.username = "Username is required when setting a password";
  return errors;
}

function PropertyModal({
  title, form, setForm, tenants, tenantLocked, currentUsernameMasked, onSubmit, onClose, isSubmitting,
}: {
  title: string;
  form: PropertyFormData;
  setForm: (updater: (f: PropertyFormData) => PropertyFormData) => void;
  tenants: { id: string; name: string }[];
  tenantLocked?: boolean;
  currentUsernameMasked?: string;
  onSubmit: () => void;
  onClose: () => void;
  isSubmitting: boolean;
}) {
  const [touched, setTouched] = useState(false);
  const errors = validatePropertyForm(form);
  const isValid = Object.keys(errors).length === 0;

  const handleSubmit = () => {
    setTouched(true);
    if (isValid) onSubmit();
  };

  return (
    <Modal title={title} onClose={onClose}>
      <div>
        <label className={labelCls}>Tenant</label>
        <select
          value={form.tenantId}
          disabled={tenantLocked}
          onChange={(e) => setForm((f) => ({ ...f, tenantId: e.target.value }))}
          className={inputCls}
        >
          <option value="">Select tenant…</option>
          {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <FieldError message={touched ? errors.tenantId : undefined} />
      </div>

      <div>
        <label className={labelCls}>Hotel ID</label>
        <input type="number" value={form.hotelId} onChange={(e) => setForm((f) => ({ ...f, hotelId: e.target.value }))}
          placeholder="275677" className={inputCls} />
        <FieldError message={touched ? errors.hotelId : undefined} />
      </div>

      <div className="pt-1 border-t border-slate-100 dark:border-slate-700">
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-3 mb-2">
          Optional: only set these if this specific property has its own dedicated machine account on Booking.com's extranet (Property → Connectivity) instead of being covered by the platform's shared Global Settings account.
          {currentUsernameMasked && <> Currently using: <span className="font-mono">{currentUsernameMasked}</span>.</>}
        </p>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Machine account username</label>
            <input type="text" value={form.username} onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
              placeholder="Leave blank to use platform default" className={inputCls} />
            <FieldError message={touched ? errors.username : undefined} />
          </div>
          <div>
            <label className={labelCls}>Machine account password</label>
            <input type="password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              placeholder="Leave blank to use platform default" className={inputCls} />
            <FieldError message={touched ? errors.password : undefined} />
          </div>
        </div>
      </div>

      <div className="flex gap-3 pt-2">
        <button
          onClick={handleSubmit}
          disabled={isSubmitting}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-50"
        >
          {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          {isSubmitting ? "Saving…" : "Save Property"}
        </button>
        <button onClick={onClose} disabled={isSubmitting} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition disabled:opacity-50">
          Cancel
        </button>
      </div>
    </Modal>
  );
}

function DeleteConfirmModal({ name, onConfirm, onClose, isDeleting }: { name: string; onConfirm: () => void; onClose: () => void; isDeleting: boolean }) {
  return (
    <Modal title="Remove Property" onClose={onClose}>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Are you sure you want to remove <span className="font-semibold text-slate-900 dark:text-white">{name}</span>?
        This will stop synchronization but preserve historical reviews.
      </p>
      <div className="flex gap-3 pt-2">
        <button
          onClick={onConfirm}
          disabled={isDeleting}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-50"
        >
          {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
          Delete
        </button>
        <button onClick={onClose} disabled={isDeleting} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition disabled:opacity-50">
          Cancel
        </button>
      </div>
    </Modal>
  );
}

function StatusBadge({ c, isSyncingNow }: { c: Connection; isSyncingNow: boolean }) {
  if (isSyncingNow) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
        <Loader2 className="w-3 h-3 animate-spin" /> Syncing
      </span>
    );
  }
  if (!c.apiEnabled) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400">
        <XCircle className="w-3 h-3" /> Inactive
      </span>
    );
  }
  if (c.healthStatus === "healthy") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
        <CheckCircle2 className="w-3 h-3" /> Healthy
      </span>
    );
  }
  if (c.healthStatus === "error") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400">
        <XCircle className="w-3 h-3" /> Connection Failed
      </span>
    );
  }
  if (c.healthStatus === "degraded") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
        <AlertCircle className="w-3 h-3" /> Degraded
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400">
      <Clock className="w-3 h-3" /> Pending
    </span>
  );
}

function ConnectionsTab({ showAddProperty, onCloseAddProperty }: { showAddProperty: boolean; onCloseAddProperty: () => void }) {
  const qc = useQueryClient();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [addForm, setAddForm] = useState<PropertyFormData>({ ...EMPTY_PROPERTY_FORM });
  const [editTarget, setEditTarget] = useState<Connection | null>(null);
  const [editForm, setEditForm] = useState<PropertyFormData>({ ...EMPTY_PROPERTY_FORM });
  const [deleteTarget, setDeleteTarget] = useState<Connection | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const { data: tenantsData } = useQuery({
    queryKey: ["sa-all-tenants-for-property-modal"],
    queryFn: () => superAdminApi.getTenants({ limit: 500 }).then((r) => r.data.data.tenants as { id: string; name: string }[]),
    enabled: showAddProperty || !!editTarget,
  });
  const tenants = tenantsData ?? [];

  const { data, isLoading } = useQuery({
    queryKey: ["sa-booking-connections"],
    queryFn: () => superAdminBookingApi.getConnections().then((r) => r.data.data as Connection[]),
    refetchInterval: 30_000,
  });

  const { data: logs } = useQuery({
    queryKey: ["sa-booking-logs", expanded],
    queryFn: () => superAdminBookingApi.getLogs(expanded!).then((r) => r.data.data),
    enabled: !!expanded,
    // Manual/forced syncs now run as a background job — poll while a log
    // panel is open so an in-progress sync's counts update live.
    refetchInterval: (query) => (query.state.data?.some((l: any) => l.status === "IN_PROGRESS") ? 3000 : false),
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
    mutationFn: ({ id, full }: { id: string; full?: boolean }) => superAdminBookingApi.forceSync(id, full),
    onMutate: ({ id }) => setSyncingId(id),
    onSuccess: (_res, { full }) => { invalidate(); toast.info(`${full ? "Full" : "Incremental"} sync queued — check Sync Logs below for progress and results.`); },
    onError: (err: any) => toast.error(err?.response?.data?.error || "Failed to queue sync"),
    // Sync runs as a background job with no completion push — clear the
    // optimistic "Syncing" badge after a reasonable window either way.
    onSettled: (_data, _err, { id }) => { setTimeout(() => setSyncingId((s) => (s === id ? null : s)), 10_000); },
  });

  const resetMutation = useMutation({
    mutationFn: (id: string) => superAdminBookingApi.resetCredentials(id),
    onSuccess: () => { invalidate(); toast.success("Credentials reset — tenant must reconnect"); },
  });

  const invalidateProperties = () => qc.invalidateQueries({ queryKey: ["sa-booking-properties"] });

  const createMutation = useMutation({
    mutationFn: (form: PropertyFormData) => superAdminBookingApi.createProperty({
      tenantId: form.tenantId,
      hotelId: form.hotelId,
      ...(form.username.trim() ? { username: form.username.trim() } : {}),
      ...(form.password.trim() ? { password: form.password.trim() } : {}),
    }),
    onSuccess: (res) => {
      invalidate();
      invalidateProperties();
      onCloseAddProperty();
      setAddForm({ ...EMPTY_PROPERTY_FORM });
      const healthy = res.data.property?.healthStatus !== "error";
      toast[healthy ? "success" : "error"](res.data.message || "Property added successfully.");
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || e?.response?.data?.message || "Failed to create property"),
  });

  const editMutation = useMutation({
    mutationFn: (form: PropertyFormData) => superAdminBookingApi.updateProperty(editTarget!.id, {
      hotelId: form.hotelId,
      ...(form.username.trim() ? { username: form.username.trim() } : {}),
      ...(form.password.trim() ? { password: form.password.trim() } : {}),
    }),
    onSuccess: () => { invalidate(); invalidateProperties(); setEditTarget(null); toast.success("Property updated"); },
    onError: (e: any) => toast.error(e?.response?.data?.error || e?.response?.data?.message || "Failed to update property"),
  });

  const deleteMutation = useMutation({
    mutationFn: () => superAdminBookingApi.deleteProperty(deleteTarget!.id),
    onSuccess: () => { invalidate(); invalidateProperties(); setDeleteTarget(null); toast.success("Property removed"); },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to delete property"),
  });

  const openEdit = (c: Connection) => {
    setEditTarget(c);
    setEditForm({ tenantId: c.businessId, hotelId: c.bookingHotelId, username: "", password: "" });
  };

  const connections = data ?? [];

  return (
    <div className="rounded-2xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-white/50 dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400 uppercase">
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
        <tbody className="divide-y divide-white dark:divide-slate-800">
          {isLoading ? (
            <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-400 dark:text-slate-500">Loading…</td></tr>
          ) : connections.length === 0 ? (
            <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-400 dark:text-slate-500">No Booking.com connections configured yet</td></tr>
          ) : (
            connections.map((c) => (
              <Fragment key={c.id}>
                <tr className="hover:bg-white/40 dark:hover:bg-slate-800/40 transition">
                  <td className="px-4 py-3 text-slate-900 dark:text-white font-medium">{c.businessName}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {c.propertyName && <div className="text-slate-900 dark:text-white font-medium">{c.propertyName}</div>}
                    <div className={c.propertyName ? "text-xs text-slate-400 dark:text-slate-500" : undefined}>{c.bookingHotelId}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 capitalize">{c.environment}</td>
                  <td className="px-4 py-3"><StatusBadge c={c} isSyncingNow={syncingId === c.id} /></td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{c.reviewCount}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{c.failedSyncs}</td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{c.lastSyncAt ? new Date(c.lastSyncAt).toLocaleString() : "Never"}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <button title="Test connection" onClick={() => testMutation.mutate(c.id)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"><PlugZap className="w-3.5 h-3.5" /></button>
                      <button title="Sync latest reviews" onClick={() => forceSyncMutation.mutate({ id: c.id })} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">
                        {syncingId === c.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                      </button>
                      <button title="Sync all reviews (full history re-fetch)" onClick={() => forceSyncMutation.mutate({ id: c.id, full: true })} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">
                        <History className="w-3.5 h-3.5" />
                      </button>
                      <button title="Edit property" onClick={() => openEdit(c)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"><Pencil className="w-3.5 h-3.5" /></button>
                      <button title={c.apiEnabled ? "Disable" : "Enable"} onClick={() => toggleMutation.mutate({ id: c.id, enabled: !c.apiEnabled })} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"><Power className="w-3.5 h-3.5" /></button>
                      <button title="Reset credentials" onClick={() => resetMutation.mutate(c.id)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"><KeyRound className="w-3.5 h-3.5" /></button>
                      <button title="View logs" onClick={() => setExpanded(expanded === c.id ? null : c.id)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"><FileText className="w-3.5 h-3.5" /></button>
                      <button title="Delete property" onClick={() => setDeleteTarget(c)} className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
                {expanded === c.id && (
                  <tr>
                    <td colSpan={8} className="px-4 py-3 bg-white/30 dark:bg-slate-800/30">
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">Sync Logs</p>
                      {c.lastError && <p className="text-xs text-red-400 mb-2">Last error: {c.lastError}</p>}
                      <div className="space-y-1 max-h-48 overflow-y-auto">
                        {(logs ?? []).length === 0 && <p className="text-xs text-slate-400 dark:text-slate-500">No sync logs yet.</p>}
                        {(logs ?? []).map((log: any) => (
                          <div key={log.id} className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-2 py-1 rounded bg-slate-50/50 dark:bg-slate-900/50">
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

      {showAddProperty && (
        <PropertyModal
          title="Add Booking.com Property"
          form={addForm}
          setForm={setAddForm}
          tenants={tenants}
          onSubmit={() => createMutation.mutate(addForm)}
          onClose={() => { onCloseAddProperty(); setAddForm({ ...EMPTY_PROPERTY_FORM }); }}
          isSubmitting={createMutation.isPending}
        />
      )}

      {editTarget && (
        <PropertyModal
          title="Edit Booking.com Property"
          form={editForm}
          setForm={setEditForm}
          tenants={tenants}
          tenantLocked
          currentUsernameMasked={editTarget.usernameMasked}
          onSubmit={() => editMutation.mutate(editForm)}
          onClose={() => setEditTarget(null)}
          isSubmitting={editMutation.isPending}
        />
      )}

      {deleteTarget && (
        <DeleteConfirmModal
          name={deleteTarget.propertyName || deleteTarget.bookingHotelId}
          onConfirm={() => deleteMutation.mutate()}
          onClose={() => setDeleteTarget(null)}
          isDeleting={deleteMutation.isPending}
        />
      )}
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
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search property or tenant…"
          className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
        />
      </div>
      <div className="rounded-2xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-white/50 dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400 uppercase">
            <tr>
              <th className="text-left px-4 py-3">Property</th>
              <th className="text-left px-4 py-3">Tenant</th>
              <th className="text-left px-4 py-3">Location</th>
              <th className="text-left px-4 py-3">Booking.com</th>
              <th className="text-left px-4 py-3">Reviews</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white dark:divide-slate-800">
            {isLoading ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-400 dark:text-slate-500">Loading…</td></tr>
            ) : properties.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-400 dark:text-slate-500">No properties found across any tenant</td></tr>
            ) : (
              properties.map((p) => (
                <tr key={`${p.businessId}:${p.hotelId}`} className="hover:bg-white/40 dark:hover:bg-slate-800/40 transition">
                  <td className="px-4 py-3 text-slate-900 dark:text-white font-medium">{p.name}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{p.businessName}</td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{[p.city, p.country].filter(Boolean).join(", ") || "-"}</td>
                  <td className="px-4 py-3">
                    {p.bookingConfigured ? (
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${p.apiEnabled ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" : "bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400"}`}>
                        {p.apiEnabled ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                        {p.apiEnabled ? "Connected" : "Configured (disabled)"}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400 dark:text-slate-500">Not configured</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{p.reviewCount}</td>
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
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search guest name or headline…"
          className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
        />
      </div>
      <div className="rounded-2xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-white/50 dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400 uppercase">
            <tr>
              <th className="text-left px-4 py-3">Date</th>
              <th className="text-left px-4 py-3">Tenant</th>
              <th className="text-left px-4 py-3">Guest</th>
              <th className="text-left px-4 py-3">Headline</th>
              <th className="text-left px-4 py-3">Score</th>
              <th className="text-left px-4 py-3">Reply</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white dark:divide-slate-800">
            {isLoading ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400 dark:text-slate-500">Loading…</td></tr>
            ) : reviews.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400 dark:text-slate-500">No reviews found across any tenant</td></tr>
            ) : (
              reviews.map((r) => (
                <tr key={r.id} className="hover:bg-white/40 dark:hover:bg-slate-800/40 transition">
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">{new Date(r.createdTimestamp).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.business.name}</td>
                  <td className="px-4 py-3 text-slate-900 dark:text-white font-medium">{r.guestName}</td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 max-w-[220px] truncate">{r.headline || "-"}</td>
                  <td className="px-4 py-3 font-semibold text-amber-400">{r.overallScore}/10</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.isReplied ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"}`}>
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
          <p className="text-xs text-slate-400 dark:text-slate-500">Page {page} of {data.totalPages} · {data.total} reviews</p>
          <div className="flex gap-1">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="px-3 py-1.5 rounded-lg border border-slate-100 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 disabled:opacity-40">Prev</button>
            <button onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))} disabled={page === data.totalPages} className="px-3 py-1.5 rounded-lg border border-slate-100 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
    </div>
  );
}
