"use client";

import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Settings, Loader2, CheckCircle2, XCircle, PlugZap, Users, Save } from "lucide-react";
import { bookingComApi, propertiesApi } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";

interface Property { id: string; name: string; }

export default function BookingSettingsPage() {
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const isOwner = String(user?.role || "").toUpperCase() === "OWNER";
  const { data: propData } = useQuery({
    queryKey: ["properties"],
    queryFn: () => propertiesApi.getAll().then((r) => r.data.data as { properties: Property[]; activeId: string | null }),
  });
  const properties = propData?.properties ?? [];
  const [hotelId, setHotelId] = useState("");

  useEffect(() => {
    if (!hotelId && propData?.activeId) setHotelId(propData.activeId);
    else if (!hotelId && properties.length > 0) setHotelId(properties[0].id);
  }, [propData, properties, hotelId]);

  const { data: config, isLoading } = useQuery({
    queryKey: ["booking-config", hotelId],
    queryFn: () => bookingComApi.getConfig(hotelId).then((r) => r.data.data),
    enabled: !!hotelId,
  });

  const [form, setForm] = useState({
    bookingHotelId: "", username: "", password: "", environment: "production" as "sandbox" | "production",
    apiBaseUrl: "", apiEnabled: false, autoSyncEnabled: false, reviewSyncEnabled: true, replyEnabled: true,
  });

  useEffect(() => {
    if (config) {
      setForm((f) => ({
        ...f,
        bookingHotelId: config.bookingHotelId ?? "",
        environment: config.environment ?? "production",
        apiBaseUrl: config.apiBaseUrl ?? "",
        apiEnabled: config.apiEnabled ?? false,
        autoSyncEnabled: config.autoSyncEnabled ?? false,
        reviewSyncEnabled: config.reviewSyncEnabled ?? true,
        replyEnabled: config.replyEnabled ?? true,
        username: "", password: "",
      }));
    } else if (hotelId) {
      setForm({ bookingHotelId: "", username: "", password: "", environment: "production", apiBaseUrl: "", apiEnabled: false, autoSyncEnabled: false, reviewSyncEnabled: true, replyEnabled: true });
    }
  }, [config, hotelId]);

  const saveMutation = useMutation({
    mutationFn: () => bookingComApi.saveConfig(hotelId, form),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["booking-config", hotelId] }); toast.success("Configuration saved"); },
    onError: (err: any) => toast.error(err?.response?.data?.error || "Failed to save configuration"),
  });

  const testMutation = useMutation({
    mutationFn: () => bookingComApi.testConnection(hotelId),
    onSuccess: (res) => toast[res.data.success ? "success" : "error"](res.data.message),
    onError: (err: any) => toast.error(err?.response?.data?.error || "Test connection failed"),
  });

  const { data: accessData, isLoading: accessLoading } = useQuery({
    queryKey: ["booking-property-access"],
    queryFn: () => bookingComApi.getPropertyAccess().then((r) => r.data.data as {
      users: { id: string; name: string; email: string; role: string; assignedHotelIds: string[] }[];
      properties: Property[];
    }),
    enabled: isOwner,
  });

  return (
    <div className="p-6 md:p-8 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Settings className="w-6 h-6 text-blue-600" /> Booking.com Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Configure the Booking.com machine account per hotel</p>
      </div>

      <div className="rounded-2xl border border-border bg-card p-6 space-y-4">
        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-300 space-y-1">
          <p>Only a <strong>machine account username and password</strong> are required — Booking.com's Guest Review API uses HTTP Basic Authentication, no separate API key or token. Obtain machine account credentials from your Booking.com partner account setup.</p>
          <p>Replies are not instant — Booking.com moderates every reply before it appears publicly. Replies to reviews with a score but no written comments are not allowed by Booking.com.</p>
        </div>

        <div>
          <label className="text-xs font-medium text-muted-foreground block mb-1.5">Hotel / Property</label>
          <select value={hotelId} onChange={(e) => setHotelId(e.target.value)} className="w-full px-3 py-2.5 text-sm rounded-xl border border-border bg-background">
            {properties.length === 0 && <option value="">No properties yet — add one under Properties</option>}
            {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>

        {hotelId && !isLoading && (
          <>
            {config?.healthStatus && (
              <div className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm ${config.healthStatus === "healthy" ? "bg-emerald-50 text-emerald-700" : config.healthStatus === "degraded" ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-700"}`}>
                {config.healthStatus === "healthy" ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                Status: {config.healthStatus} {config.lastSyncAt && `· Last sync ${new Date(config.lastSyncAt).toLocaleString()}`}
                {config.lastError && ` · ${config.lastError}`}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <TextField label="Booking Hotel ID" value={form.bookingHotelId} onChange={(v) => setForm((f) => ({ ...f, bookingHotelId: v }))} required />
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1.5">Environment</label>
                <select value={form.environment} onChange={(e) => setForm((f) => ({ ...f, environment: e.target.value as "sandbox" | "production" }))} className="w-full px-3 py-2.5 text-sm rounded-xl border border-border bg-background">
                  <option value="sandbox">Sandbox</option>
                  <option value="production">Production</option>
                </select>
              </div>
              <TextField label="Machine Account Username" value={form.username} onChange={(v) => setForm((f) => ({ ...f, username: v }))} placeholder={config?.hasCredentials ? `Currently set (${config.usernameMasked})` : "Enter username"} />
              <TextField label="Machine Account Password" value={form.password} onChange={(v) => setForm((f) => ({ ...f, password: v }))} type="password" placeholder={config?.hasCredentials ? "•••••••• (leave blank to keep)" : "Enter password"} />
              <div className="sm:col-span-2">
                <TextField label="API Base URL (optional override)" value={form.apiBaseUrl} onChange={(v) => setForm((f) => ({ ...f, apiBaseUrl: v }))} placeholder="https://supply-xml.booking.com" />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <Toggle label="API Enabled" checked={form.apiEnabled} onChange={(v) => setForm((f) => ({ ...f, apiEnabled: v }))} />
              <Toggle label="Auto Sync Enabled (every 30 min)" checked={form.autoSyncEnabled} onChange={(v) => setForm((f) => ({ ...f, autoSyncEnabled: v }))} />
              <Toggle label="Review Sync Enabled" checked={form.reviewSyncEnabled} onChange={(v) => setForm((f) => ({ ...f, reviewSyncEnabled: v }))} />
              <Toggle label="Reply Enabled" checked={form.replyEnabled} onChange={(v) => setForm((f) => ({ ...f, replyEnabled: v }))} />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending || !form.bookingHotelId.trim()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-sm font-medium hover:opacity-90 disabled:opacity-50 transition"
              >
                {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Save Configuration
              </button>
              <button
                onClick={() => testMutation.mutate()}
                disabled={testMutation.isPending || !config}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-sm font-medium hover:bg-muted disabled:opacity-50 transition"
              >
                {testMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlugZap className="w-4 h-4" />}
                Test Connection
              </button>
            </div>
          </>
        )}
      </div>

      {isOwner && (
        <div className="rounded-2xl border border-border bg-card p-6 space-y-4">
          <div>
            <p className="text-sm font-semibold text-foreground flex items-center gap-2"><Users className="w-4 h-4" /> Property Access</p>
            <p className="text-xs text-muted-foreground mt-1">
              As the OWNER you always see every property. Everyone else (Admin, Manager, Reception) only sees the properties you assign them below.
            </p>
          </div>

          {accessLoading ? (
            <div className="h-24 rounded-xl bg-muted/30 animate-pulse" />
          ) : (
            <PropertyAccessTable
              users={accessData?.users ?? []}
              properties={accessData?.properties ?? []}
              onSaved={() => qc.invalidateQueries({ queryKey: ["booking-property-access"] })}
            />
          )}
        </div>
      )}
    </div>
  );
}

function PropertyAccessTable({
  users, properties, onSaved,
}: {
  users: { id: string; name: string; email: string; role: string; assignedHotelIds: string[] }[];
  properties: Property[];
  onSaved: () => void;
}) {
  const [selections, setSelections] = useState<Record<string, string[]>>(
    () => Object.fromEntries(users.map((u) => [u.id, u.assignedHotelIds])),
  );

  useEffect(() => {
    setSelections(Object.fromEntries(users.map((u) => [u.id, u.assignedHotelIds])));
  }, [users]);

  const saveMutation = useMutation({
    mutationFn: ({ userId, hotelIds }: { userId: string; hotelIds: string[] }) => bookingComApi.setPropertyAccess(userId, hotelIds),
    onSuccess: () => { toast.success("Property access updated"); onSaved(); },
    onError: (err: any) => toast.error(err?.response?.data?.error || "Failed to update property access"),
  });

  if (users.length === 0) return <p className="text-sm text-muted-foreground">No other team members yet.</p>;
  if (properties.length === 0) return <p className="text-sm text-muted-foreground">Add a property first under Properties.</p>;

  const toggle = (userId: string, hotelId: string) => {
    setSelections((s) => {
      const current = s[userId] ?? [];
      const next = current.includes(hotelId) ? current.filter((h) => h !== hotelId) : [...current, hotelId];
      return { ...s, [userId]: next };
    });
  };

  return (
    <div className="space-y-4">
      {users.map((u) => (
        <div key={u.id} className="p-3 rounded-xl border border-border">
          <div className="flex items-center justify-between mb-2">
            <div>
              <p className="text-sm font-medium text-foreground">{u.name} <span className="text-xs text-muted-foreground">({u.role})</span></p>
              <p className="text-xs text-muted-foreground">{u.email}</p>
            </div>
            <button
              onClick={() => saveMutation.mutate({ userId: u.id, hotelIds: selections[u.id] ?? [] })}
              disabled={saveMutation.isPending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 transition"
            >
              {saveMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {properties.map((p) => {
              const checked = (selections[u.id] ?? []).includes(p.id);
              return (
                <label key={p.id} className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs cursor-pointer border ${checked ? "bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-900/20" : "border-border text-muted-foreground"}`}>
                  <input type="checkbox" checked={checked} onChange={() => toggle(u.id, p.id)} className="w-3 h-3" />
                  {p.name}
                </label>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function TextField({ label, value, onChange, type = "text", placeholder, required }: { label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string; required?: boolean }) {
  return (
    <div>
      <label className="text-xs font-medium text-muted-foreground block mb-1.5">{label}{required && " *"}</label>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-full px-3 py-2.5 text-sm rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/20" />
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between px-3 py-2.5 rounded-xl border border-border cursor-pointer">
      <span className="text-sm text-foreground">{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4" />
    </label>
  );
}
