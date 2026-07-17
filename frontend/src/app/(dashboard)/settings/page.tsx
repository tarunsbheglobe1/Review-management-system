"use client";

import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Globe, Brain, Building2,
  Eye, EyeOff, Save, Check, AlertCircle, Shield,
  ChevronRight, Loader2, TestTube, RefreshCw,
  WifiOff, Wifi, Link2, Clock, FileText, BarChart3,
  Zap, Calendar, Search, X, ExternalLink, Settings,
  MapPin, Phone, AtSign, Star, Users, Utensils,
  Waves, Dumbbell, Car, Wifi as WifiIcon, Coffee,
  BriefcaseBusiness, Sparkles, ChevronDown, ChevronUp,
  QrCode, Download, Trash2, Copy, Plus,
} from "lucide-react";
import { toast } from "sonner";
import QRCode from "qrcode";
import { settingsApi, googleApi, analyticsApi, reviewQrApi } from "@/lib/api";
import { formatRelativeTime } from "@/lib/utils";

type Section = "integration" | "google" | "openai" | "business" | "qrcodes";

const sections: { id: Section; label: string; icon: React.ElementType; description: string }[] = [
  { id: "integration",   label: "Integration",         icon: Link2,     description: "Google connection & sync" },
  { id: "google",        label: "Google API Keys",     icon: Globe,     description: "API key & property location" },
  { id: "openai",        label: "OpenAI / AI",         icon: Brain,     description: "AI model & tone configuration" },
  { id: "business",      label: "Operator Profile",    icon: Building2, description: "Property details used by AI" },
  { id: "qrcodes",       label: "QR Codes",            icon: QrCode,    description: "Review-page QR codes" },
];

// ─── Shared field components ──────────────────────────────────────────────────

function SecretInput({
  value,
  onChange,
  placeholder,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder={placeholder ?? "••••••••••••••••••••••••"}
        className="w-full pr-10 pl-3 py-2.5 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring placeholder:text-muted-foreground/40 font-mono disabled:opacity-50"
      />
      <button
        type="button"
        onClick={() => setShow(!show)}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
      >
        {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}

function FormField({
  label,
  description,
  children,
  required,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 py-4 border-b border-border last:border-0">
      <div>
        <label className="text-sm font-medium text-foreground">
          {label}
          {required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
        {description && (
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      <div className="md:col-span-2">{children}</div>
    </div>
  );
}

function SaveButton({
  saving,
  saved,
  onClick,
  disabled,
}: {
  saving: boolean;
  saved: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={saving || disabled}
      className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-all ${
        saved
          ? "bg-green-500 text-white"
          : "bg-primary text-primary-foreground hover:opacity-90"
      } disabled:opacity-60`}
    >
      {saving ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" />
          Saving…
        </>
      ) : saved ? (
        <>
          <Check className="w-4 h-4" />
          Saved!
        </>
      ) : (
        <>
          <Save className="w-4 h-4" />
          Save Changes
        </>
      )}
    </button>
  );
}

function SectionSkeleton() {
  return (
    <div className="space-y-6 py-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="grid grid-cols-3 gap-3 py-4 border-b border-border">
          <div className="space-y-1.5">
            <div className="h-4 w-28 bg-muted/60 rounded animate-pulse" />
            <div className="h-3 w-44 bg-muted/40 rounded animate-pulse" />
          </div>
          <div className="col-span-2">
            <div className="h-10 bg-muted/40 rounded-lg animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}

// Google Integration, Google API Keys, and Operator Profile are now
// Super-Admin-managed only — every tenant role can still see the current
// values, but every input/button inside is disabled via a native
// <fieldset disabled>, and the backend independently rejects any write to
// these (see routes/google.ts blockTenantWrite and routes/settings.ts
// SUPERADMIN_ONLY_SECTIONS) — this is a visual aid, not the real enforcement.
function ReadOnlyLock({ children }: { children: React.ReactNode }) {
  return (
    <fieldset disabled className="space-y-0">
      <div className="flex items-center gap-2 px-3 py-2 mb-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-lg">
        <Shield className="w-4 h-4 text-amber-500 flex-shrink-0" />
        <span className="text-xs font-medium text-amber-700 dark:text-amber-400">Managed by your Super Admin — read only. Contact them to make changes.</span>
      </div>
      <div className="opacity-70 pointer-events-none">
        {children}
      </div>
    </fieldset>
  );
}

// ─── Section: Integration ─────────────────────────────────────────────────────

interface GoogleStatus {
  connected: boolean;
  businessName?: string;
  location?: string;
  lastSyncAt?: string;
  totalReviews?: number;
  accountId?: string | null;
  locationId?: string | null;
  businessConfigured?: boolean;
  setupStatus?: string | null;
}

interface SyncLog {
  id: string;
  status: "success" | "failed" | "running";
  reviewsSynced: number;
  newReviews: number;
  startedAt: string;
  duration?: number;
  error?: string;
}

function IntegrationSection() {
  const queryClient = useQueryClient();
  const [autoSync, setAutoSync] = useState(true);
  const [syncInterval, setSyncInterval] = useState("hourly");

  const { data: status, isLoading: statusLoading } = useQuery({
    queryKey: ["google-status"],
    queryFn: () => googleApi.getStatus().then((r) => r.data.data as GoogleStatus),
    retry: 1,
  });

  useEffect(() => {
    const s = status as any;
    if (s?.autoSync !== undefined) setAutoSync(s.autoSync);
    if (s?.syncInterval) setSyncInterval(s.syncInterval);
  }, [status]);

  const { data: syncLogsData, isLoading: logsLoading } = useQuery({
    queryKey: ["sync-logs"],
    queryFn: () => googleApi.getSyncLogs().then((r) => r.data.data as SyncLog[]),
    enabled: status?.connected === true,
    retry: 1,
  });

  const { data: summary } = useQuery({
    queryKey: ["analytics-summary"],
    queryFn: () => analyticsApi.getSummary().then((r) => r.data.data),
    enabled: status?.connected === true,
    retry: 1,
  });

  const connected = status?.connected ?? false;
  const syncLogs = syncLogsData ?? [];

  // Connect/disconnect/discover are Super-Admin-managed only (buttons below
  // render disabled) — no mutations needed for them on the tenant side.

  const syncMutation = useMutation({
    mutationFn: () => googleApi.syncReviews(),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["sync-logs"] });
      queryClient.invalidateQueries({ queryKey: ["reviews-recent"] });
      queryClient.invalidateQueries({ queryKey: ["analytics-summary"] });
      const count = res.data?.data?.newReviews ?? 0;
      toast.success("Sync complete!", {
        description: `${count} new review${count !== 1 ? "s" : ""} fetched from Google.`,
      });
    },
    onError: () => toast.error("Sync failed. Check your Google connection."),
  });

  const statsItems = [
    {
      label: "Total Reviews",
      value: status?.totalReviews != null ? String(status.totalReviews) : (summary?.totalReviews != null ? String(summary.totalReviews) : "—"),
      icon: FileText, color: "text-blue-500", bg: "bg-blue-50 dark:bg-blue-900/20",
    },
    {
      label: "Last Sync",
      value: status?.lastSyncAt ? formatRelativeTime(status.lastSyncAt) : "Never",
      icon: Clock, color: "text-green-500", bg: "bg-green-50 dark:bg-green-900/20",
    },
    {
      label: "Avg Rating",
      value: summary?.averageRating != null ? `${Number(summary.averageRating).toFixed(1)} ★` : "—",
      icon: BarChart3, color: "text-amber-500", bg: "bg-amber-50 dark:bg-amber-900/20",
    },
    {
      label: "Reply Rate",
      value: summary?.replyRate != null ? `${Math.round(summary.replyRate)}%` : "—",
      icon: Zap, color: "text-violet-500", bg: "bg-violet-50 dark:bg-violet-900/20",
    },
  ];

  const CONNECTION_LOCKED_TITLE = "Managed by your Super Admin — contact them to make changes.";

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold text-foreground">Google Integration</h3>
        <p className="text-sm text-muted-foreground">Connect and manage your Google Business Profile</p>
      </div>

      {/* Connecting/disconnecting the account is Super-Admin-managed; syncing
          reviews below is not — the backend independently enforces this
          split (see routes/google.ts blockTenantWrite), this banner is just
          the visible half. */}
      <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-lg">
        <Shield className="w-4 h-4 text-amber-500 flex-shrink-0" />
        <span className="text-xs font-medium text-amber-700 dark:text-amber-400">Connecting or disconnecting your Google account is managed by your Super Admin. Syncing reviews is still available below.</span>
      </div>

      {/* Connection card */}
      <div className={`rounded-xl border-2 p-5 ${connected ? "border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/10" : "border-border bg-muted/20"}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-xl ${connected ? "bg-white dark:bg-gray-900 shadow-md" : "bg-muted"}`}>
              {connected ? "🔗" : "🔌"}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-foreground">Google Business Profile</h4>
                {statusLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
                ) : connected ? (
                  <span className="flex items-center gap-1 px-2 py-0.5 bg-green-100 dark:bg-green-900/30 border border-green-200 dark:border-green-800 rounded-full text-xs font-medium text-green-700 dark:text-green-400">
                    <Check className="w-3 h-3" /> Connected
                  </span>
                ) : (
                  <span className="flex items-center gap-1 px-2 py-0.5 bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-full text-xs font-medium text-gray-600 dark:text-gray-400">
                    <X className="w-3 h-3" /> Not Connected
                  </span>
                )}
              </div>
              {connected ? (
                <div className="space-y-0.5 mt-1">
                  <p className="text-xs text-muted-foreground">
                    {status?.businessName ?? "Your Business"}{status?.location ? ` · ${status.location}` : ""}
                  </p>
                  {status?.lastSyncAt && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Last synced: {formatRelativeTime(status.lastSyncAt)}
                      {status.totalReviews != null && ` · ${status.totalReviews} reviews`}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground mt-1">Connect to start fetching and managing reviews</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {connected ? (
              <>
                <button
                  onClick={() => syncMutation.mutate()}
                  disabled={syncMutation.isPending}
                  className="flex items-center gap-2 px-3 py-2 bg-white dark:bg-gray-900 border border-border rounded-lg text-xs font-medium hover:shadow-md transition-all disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncMutation.isPending ? "animate-spin text-blue-500" : ""}`} />
                  {syncMutation.isPending ? "Syncing..." : "Sync Now"}
                </button>
                <button
                  disabled
                  title={CONNECTION_LOCKED_TITLE}
                  className="px-3 py-2 border border-red-200 dark:border-red-800 text-red-500 rounded-lg text-xs font-medium opacity-50 cursor-not-allowed"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                disabled
                title={CONNECTION_LOCKED_TITLE}
                className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-500 to-violet-600 text-white text-sm font-medium rounded-lg shadow-lg shadow-blue-500/20 opacity-50 cursor-not-allowed"
              >
                <Link2 className="w-4 h-4" />
                Connect Google Account
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Business Profile setup banner */}
      {connected && status?.businessConfigured === false && (
        <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/10">
          <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Business Profile location not found</p>
            <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
              OAuth is connected but no business listing found. To fetch all reviews and reply on Google, claim your business:
            </p>
            <ol className="text-xs text-amber-700 dark:text-amber-400 mt-1.5 ml-3 list-decimal space-y-0.5">
              <li>Go to <a href="https://business.google.com" target="_blank" rel="noopener noreferrer" className="underline font-medium">business.google.com</a> and sign in</li>
              <li>Search for your business and click <strong>Claim this business</strong></li>
              <li>Complete Google&apos;s verification process</li>
              <li>Return here and click <strong>Discover Account</strong></li>
            </ol>
          </div>
          <button
            disabled
            title={CONNECTION_LOCKED_TITLE}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 text-white text-xs font-medium rounded-lg opacity-50 cursor-not-allowed flex-shrink-0"
          >
            <Search className="w-3.5 h-3.5" /> Discover Account
          </button>
        </div>
      )}

      {/* Discover button when configured */}
      {connected && status?.businessConfigured === true && (
        <div className="flex items-center justify-between p-4 rounded-xl border border-border bg-muted/20">
          <div>
            <p className="text-sm font-medium text-foreground">Business location configured</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Account and location are auto-detected. Re-run discovery if you switch businesses.
            </p>
          </div>
          <button
            disabled
            title={CONNECTION_LOCKED_TITLE}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-border text-xs font-medium rounded-lg opacity-50 cursor-not-allowed"
          >
            <Search className="w-3.5 h-3.5" /> Re-discover Account
          </button>
        </div>
      )}

      {/* Stats */}
      {connected && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {statsItems.map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="bg-card border border-border rounded-xl p-4">
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center mb-2.5 ${stat.bg}`}>
                  <Icon className={`w-3.5 h-3.5 ${stat.color}`} />
                </div>
                <p className="text-base font-bold text-foreground">{stat.value}</p>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Auto Sync */}
        <div className="bg-card border border-border rounded-xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <Settings className="w-4 h-4 text-muted-foreground" />
            <h4 className="text-sm font-semibold">Auto Sync</h4>
          </div>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Automatic Sync</p>
                <p className="text-xs text-muted-foreground">Automatically fetch new reviews</p>
              </div>
              <button
                onClick={() => setAutoSync(!autoSync)}
                className={`relative w-11 h-6 rounded-full transition-colors ${autoSync ? "bg-blue-500" : "bg-muted"}`}
              >
                <div className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-all ${autoSync ? "left-6" : "left-1"}`} />
              </button>
            </div>
            {autoSync && (
              <div>
                <p className="text-sm font-medium mb-2">Frequency</p>
                <div className="grid grid-cols-3 gap-2">
                  {["15min", "hourly", "daily"].map((interval) => (
                    <button
                      key={interval}
                      onClick={() => setSyncInterval(interval)}
                      className={`py-2 text-xs font-medium rounded-lg border transition-all ${
                        syncInterval === interval ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-muted"
                      }`}
                    >
                      {interval === "15min" ? "Every 15 min" : interval === "hourly" ? "Every Hour" : "Daily"}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="pt-3 border-t border-border">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Calendar className="w-3.5 h-3.5" />
                <span>{autoSync ? `Auto-sync enabled (${syncInterval})` : "Auto-sync disabled"}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Security */}
        <div className="bg-card border border-border rounded-xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <Shield className="w-4 h-4 text-green-500" />
            <h4 className="text-sm font-semibold">Security & Permissions</h4>
          </div>
          <div className="space-y-2">
            {[
              { icon: connected ? Check : AlertCircle, color: connected ? "text-green-500" : "text-amber-500", bg: connected ? "bg-green-50 dark:bg-green-900/20" : "bg-amber-50 dark:bg-amber-900/20", label: "Business Profile API", desc: connected ? "Read & reply to reviews — connected" : "Not connected" },
              { icon: connected ? Check : AlertCircle, color: connected ? "text-green-500" : "text-amber-500", bg: connected ? "bg-green-50 dark:bg-green-900/20" : "bg-amber-50 dark:bg-amber-900/20", label: "Google Places API", desc: "Fetch business details and ratings" },
              { icon: connected ? Check : X, color: connected ? "text-green-500" : "text-muted-foreground", bg: connected ? "bg-green-50 dark:bg-green-900/20" : "bg-muted", label: "OAuth 2.0", desc: connected ? "Secure token-based access active" : "Not authenticated" },
              { icon: Shield, color: "text-blue-500", bg: "bg-blue-50 dark:bg-blue-900/20", label: "Token Auto-refresh", desc: "Automatic re-authentication" },
            ].map((item, i) => {
              const Icon = item.icon;
              return (
                <div key={i} className="flex items-center gap-3 p-3 bg-muted/30 rounded-lg">
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${item.bg}`}>
                    <Icon className={`w-3.5 h-3.5 ${item.color}`} />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-foreground">{item.label}</p>
                    <p className="text-xs text-muted-foreground">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
          <a href="https://console.cloud.google.com" target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1.5 mt-4 text-xs text-blue-500 hover:text-blue-600 font-medium">
            <ExternalLink className="w-3 h-3" /> Manage in Google Cloud Console
          </a>
        </div>
      </div>

      {/* Sync History */}
      <div className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h4 className="text-sm font-semibold">Sync History</h4>
          <span className="text-xs text-muted-foreground">Recent syncs</span>
        </div>
        {logsLoading ? (
          <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-10 bg-muted/40 rounded animate-pulse" />)}</div>
        ) : !connected ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <WifiOff className="w-8 h-8 text-muted-foreground mb-2 opacity-40" />
            <p className="text-sm text-muted-foreground">Connect Google to see sync history</p>
          </div>
        ) : syncLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <RefreshCw className="w-8 h-8 text-muted-foreground mb-2 opacity-40" />
            <p className="text-sm text-muted-foreground">No syncs yet — click &quot;Sync Now&quot; to fetch reviews</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  {["Status", "Reviews Synced", "New", "Time", "Duration"].map((h) => (
                    <th key={h} className="text-left py-2 px-3 text-xs font-medium text-muted-foreground">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {syncLogs.slice(0, 10).map((log) => (
                  <tr key={log.id} className="border-b border-border/50 last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="py-3 px-3">
                      {log.status === "success" ? (
                        <span className="flex items-center gap-1.5 text-xs font-medium text-green-600 dark:text-green-400"><Check className="w-3 h-3" />Success</span>
                      ) : log.status === "running" ? (
                        <span className="flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400"><Loader2 className="w-3 h-3 animate-spin" />Running</span>
                      ) : (
                        <span className="flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"><X className="w-3 h-3" />Failed</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-foreground">{log.reviewsSynced}</td>
                    <td className="py-3 px-3">
                      {log.newReviews > 0 ? (
                        <span className="text-xs font-medium text-blue-600 dark:text-blue-400">+{log.newReviews}</span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-muted-foreground">{formatRelativeTime(log.startedAt)}</td>
                    <td className="py-3 px-3 text-xs text-muted-foreground">
                      {log.status === "success" && log.duration != null ? `${log.duration}s` : log.error ? <span className="text-red-500">{log.error}</span> : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Section: Google ──────────────────────────────────────────────────────────

function GoogleSettings({ initialData }: { initialData: Record<string, unknown> }) {
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const [form, setForm] = useState({
    accountId:  String(initialData.accountId  ?? ""),
    locationId: String(initialData.locationId ?? ""),
  });
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const { data: googleStatus } = useQuery({
    queryKey: ["google-status"],
    queryFn: () => googleApi.getStatus().then((r) => r.data.data as { connected: boolean }),
    retry: 1,
  });

  const saveMutation = useMutation({
    mutationFn: (data: Record<string, string>) => settingsApi.update("google", data),
    onSuccess: () => {
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      toast.success("Google settings saved successfully");
      setTimeout(() => setSaved(false), 3000);
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? "Failed to save";
      toast.error(msg);
    },
  });

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await settingsApi.testConnection("google");
      const result = res.data.data as { success: boolean; message: string };
      setTestResult(result);
      if (result.success) toast.success(result.message);
      else toast.error(result.message);
    } catch {
      setTestResult({ success: false, message: "Connection test failed" });
      toast.error("Connection test failed");
    } finally {
      setTesting(false);
    }
  };

  const isConnected = googleStatus?.connected === true;

  return (
    <ReadOnlyLock>
    <div>
      <div className="flex items-center justify-between mb-2">
        <div>
          <h3 className="text-base font-semibold text-foreground">Google API Configuration</h3>
          <p className="text-sm text-muted-foreground">API keys and OAuth credentials for Google Business Profile</p>
        </div>
        <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border ${isConnected ? "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-600 dark:text-green-400" : "bg-muted border-border text-muted-foreground"}`}>
          {isConnected ? (
            <><span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />Connected</>
          ) : (
            <><WifiOff className="w-3 h-3" />Not Connected</>
          )}
        </div>
      </div>

      <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-lg p-3 flex gap-2 mb-5">
        <AlertCircle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
        <p className="text-xs text-amber-700 dark:text-amber-400 leading-relaxed">
          The Place ID is managed by your Super Admin and shown here read-only. Contact them to change it.
        </p>
      </div>

      <div className="space-y-0">
        <FormField label="Place ID" description="Managed by Super Admin">
          <input value={String(initialData.placeId ?? "") || "Not configured"} readOnly disabled className="w-full px-3 py-2.5 text-sm bg-muted/50 border border-border rounded-lg font-mono text-muted-foreground cursor-not-allowed" />
        </FormField>
        <FormField label="Business Account ID" description="Your Google Business Profile account ID (auto-filled by Discover Account)">
          <input value={form.accountId} onChange={(e) => set("accountId", e.target.value)} placeholder="accounts/…" className="w-full px-3 py-2.5 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring font-mono placeholder:text-muted-foreground/40" />
        </FormField>
        <FormField label="Location ID" description="Your specific business location ID (auto-filled by Discover Account)">
          <input value={form.locationId} onChange={(e) => set("locationId", e.target.value)} placeholder="locations/…" className="w-full px-3 py-2.5 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring font-mono placeholder:text-muted-foreground/40" />
        </FormField>
      </div>

      {testResult && (
        <div className={`mt-4 flex items-center gap-2 p-3 rounded-lg text-sm ${testResult.success ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-800" : "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800"}`}>
          {testResult.success ? <Wifi className="w-4 h-4 flex-shrink-0" /> : <WifiOff className="w-4 h-4 flex-shrink-0" />}
          {testResult.message}
        </div>
      )}

      <div className="flex items-center justify-end gap-3 pt-5 mt-2">
        <button onClick={handleTest} disabled={testing} className="flex items-center gap-2 px-4 py-2 text-sm border border-border rounded-lg hover:bg-muted transition-colors disabled:opacity-60">
          {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <TestTube className="w-3.5 h-3.5" />}
          {testing ? "Testing…" : "Test Connection"}
        </button>
        <SaveButton saving={saveMutation.isPending} saved={saved} onClick={() => saveMutation.mutate(form)} />
      </div>
    </div>
    </ReadOnlyLock>
  );
}

// ─── Section: OpenAI ──────────────────────────────────────────────────────────

function OpenAISettings({ initialData }: { initialData: Record<string, unknown> }) {
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({
    provider:    String(initialData.provider    ?? "openai"),
    apiKey:      "",
    model:       String(initialData.model       ?? "gpt-4o-mini"),
    nimApiKey:   "",
    nimModel:    String(initialData.nimModel    ?? "nvidia/llama-3.3-nemotron-super-49b-v1"),
    temperature: String(initialData.temperature ?? "0.7"),
    maxTokens:   String(initialData.maxTokens   ?? "400"),
    defaultTone: String(initialData.defaultTone ?? "professional"),
    autoReply:   String(initialData.autoReply   ?? "false"),
  });
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const isNim = form.provider === "nvidia_nim";

  const saveMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => settingsApi.update("openai", data),
    onSuccess: () => {
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      toast.success("AI settings saved");
      setTimeout(() => setSaved(false), 3000);
    },
    onError: () => toast.error("Failed to save AI settings"),
  });

  return (
    <div>
      <h3 className="text-base font-semibold mb-1">AI Configuration</h3>
      <p className="text-sm text-muted-foreground mb-5">Configure your AI provider for intelligent review reply generation</p>

      {/* Provider selector */}
      <FormField label="AI Provider" description="Choose which AI service to use for generating replies">
        <div className="grid grid-cols-2 gap-3">
          {[
            { value: "openai",     label: "OpenAI",      sub: "GPT-4o, GPT-4o Mini" },
            { value: "nvidia_nim", label: "NVIDIA NIM",  sub: "Nemotron & Llama models" },
          ].map((p) => (
            <button
              key={p.value}
              onClick={() => set("provider", p.value)}
              className={`flex flex-col items-start p-3 rounded-lg border-2 text-left transition-all ${
                form.provider === p.value
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-muted-foreground/40"
              }`}
            >
              <span className="text-sm font-semibold">{p.label}</span>
              <span className="text-xs text-muted-foreground mt-0.5">{p.sub}</span>
            </button>
          ))}
        </div>
      </FormField>

      {/* OpenAI fields */}
      {!isNim && (
        <>
          <FormField label="OpenAI API Key" description="Your OpenAI API key — get one at platform.openai.com" required>
            <SecretInput value={form.apiKey} onChange={(v) => set("apiKey", v)} placeholder={initialData.apiKey ? "sk-***masked*** (configured)" : "sk-proj-…"} />
          </FormField>
          <FormField label="OpenAI Model" description="Select the GPT model for reply generation">
            <select value={form.model} onChange={(e) => set("model", e.target.value)} className="w-full px-3 py-2.5 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring">
              <option value="gpt-4o">GPT-4o (Best quality)</option>
              <option value="gpt-4o-mini">GPT-4o Mini (Faster & cheaper)</option>
              <option value="gpt-4-turbo">GPT-4 Turbo</option>
              <option value="gpt-3.5-turbo">GPT-3.5 Turbo (Economic)</option>
            </select>
          </FormField>
        </>
      )}

      {/* NVIDIA NIM fields */}
      {isNim && (
        <>
          <FormField label="NVIDIA NIM API Key" description="Your NVIDIA API key from integrate.api.nvidia.com" required>
            <SecretInput value={form.nimApiKey} onChange={(v) => set("nimApiKey", v)} placeholder={initialData.nimApiKey ? "nvapi-***masked***" : "nvapi-…"} />
          </FormField>
          <FormField label="NVIDIA Model" description="Select the NVIDIA NIM model for reply generation">
            <select value={form.nimModel} onChange={(e) => set("nimModel", e.target.value)} className="w-full px-3 py-2.5 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring">
              <option value="nvidia/llama-3.3-nemotron-super-49b-v1">Llama 3.3 Nemotron Super 49B (Recommended)</option>
              <option value="nvidia/nemotron-3-ultra-550b-a55b">Nemotron Ultra 550B (Most powerful)</option>
              <option value="meta/llama-3.1-70b-instruct">Llama 3.1 70B Instruct</option>
              <option value="meta/llama-3.1-8b-instruct">Llama 3.1 8B Instruct (Fastest)</option>
              <option value="mistralai/mistral-large-2-instruct">Mistral Large 2</option>
            </select>
          </FormField>
          <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800 rounded-lg p-3 flex gap-2 mb-1">
            <AlertCircle className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-blue-700 dark:text-blue-400">
              Uses NVIDIA&apos;s OpenAI-compatible API at <code className="font-mono">integrate.api.nvidia.com/v1</code>. Get your key at nvidia.com/en-us/ai.
            </p>
          </div>
        </>
      )}

      <FormField label="Default Tone" description="Default tone used for auto-generated and manual AI replies">
        <select value={form.defaultTone} onChange={(e) => set("defaultTone", e.target.value)} className="w-full px-3 py-2.5 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring">
          <option value="professional">Professional</option>
          <option value="friendly">Friendly</option>
          <option value="formal">Formal</option>
          <option value="luxury">Luxury Hotel</option>
          <option value="hospitality">Hospitality</option>
          <option value="empathetic">Empathetic</option>
        </select>
      </FormField>

      <FormField label="Temperature" description="Controls creativity (0 = focused, 1 = creative). Recommended: 0.7">
        <div className="space-y-2">
          <input type="range" min="0" max="1" step="0.1" value={form.temperature} onChange={(e) => set("temperature", e.target.value)} className="w-full accent-blue-500" />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Focused (0)</span>
            <span className="font-medium text-foreground">{form.temperature}</span>
            <span>Creative (1)</span>
          </div>
        </div>
      </FormField>

      <FormField label="Max Tokens" description="Maximum reply length (~400 tokens ≈ 300 words)">
        <input type="number" value={form.maxTokens} onChange={(e) => set("maxTokens", e.target.value)} min={100} max={2000} className="w-full px-3 py-2.5 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring" />
      </FormField>

      <FormField label="Auto-Generate Replies" description="Automatically generate AI reply suggestions for every new review synced from Google">
        <div className="flex items-start gap-3">
          <button
            onClick={() => set("autoReply", form.autoReply === "true" ? "false" : "true")}
            className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 mt-0.5 ${form.autoReply === "true" ? "bg-blue-500" : "bg-muted"}`}
          >
            <div className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-all ${form.autoReply === "true" ? "left-6" : "left-1"}`} />
          </button>
          <div>
            <span className="text-sm text-foreground">{form.autoReply === "true" ? "Enabled" : "Disabled"}</span>
            {form.autoReply === "true" && (
              <p className="text-xs text-muted-foreground mt-0.5">
                When a new review is synced, a reply draft will be pre-generated using {isNim ? "NVIDIA NIM" : "OpenAI"} and shown in the Reviews page.
              </p>
            )}
          </div>
        </div>
      </FormField>

      <div className="flex justify-end pt-5">
        <SaveButton saving={saveMutation.isPending} saved={saved} onClick={() => saveMutation.mutate(form)} />
      </div>
    </div>
  );
}

// ─── Section: Business / Operator Profile ────────────────────────────────────

const AMENITIES = [
  { key: "pool",           label: "Swimming Pool",     icon: Waves },
  { key: "spa",            label: "Spa & Wellness",    icon: Sparkles },
  { key: "gym",            label: "Fitness Center",    icon: Dumbbell },
  { key: "restaurant",     label: "Restaurant",        icon: Utensils },
  { key: "bar",            label: "Bar / Lounge",      icon: Coffee },
  { key: "parking",        label: "Free Parking",      icon: Car },
  { key: "wifi",           label: "Free Wi-Fi",        icon: WifiIcon },
  { key: "roomService",    label: "Room Service",      icon: BriefcaseBusiness },
  { key: "airportShuttle", label: "Airport Shuttle",   icon: Car },
  { key: "petFriendly",    label: "Pet Friendly",      icon: Users },
  { key: "breakfast",      label: "Breakfast Included",icon: Coffee },
  { key: "conferenceRoom", label: "Conference Room",   icon: BriefcaseBusiness },
  { key: "laundry",        label: "Laundry Service",   icon: BriefcaseBusiness },
  { key: "beachfront",     label: "Beachfront",        icon: Waves },
  { key: "frontDesk24h",   label: "24h Front Desk",    icon: Clock },
  { key: "evCharging",     label: "EV Charging",       icon: Zap },
];

function ProfileCard({ title, icon: Icon, children, defaultOpen = true }: {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-border rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-5 py-4 bg-muted/30 hover:bg-muted/50 transition-colors text-left"
      >
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm font-semibold text-foreground">{title}</span>
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>
      {open && <div className="px-5 pb-5 pt-1">{children}</div>}
    </div>
  );
}

function BusinessSettings({ initialData }: { initialData: Record<string, unknown> }) {
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);

  const parseAmenities = (): Record<string, boolean> => {
    try {
      const raw = initialData.amenities;
      if (typeof raw === "string") return JSON.parse(raw);
      if (typeof raw === "object" && raw !== null) return raw as Record<string, boolean>;
    } catch { /* ignore */ }
    return {};
  };

  const parseLanguages = (): string[] => {
    try {
      const raw = initialData.languages;
      if (typeof raw === "string") return JSON.parse(raw);
      if (Array.isArray(raw)) return raw;
    } catch { /* ignore */ }
    return ["English"];
  };

  const [form, setForm] = useState({
    // Identity
    name:           String(initialData.name           ?? ""),
    propertyType:   String(initialData.propertyType   ?? "hotel"),
    starRating:     String(initialData.starRating      ?? ""),
    tagline:        String(initialData.tagline         ?? ""),
    yearEstablished:String(initialData.yearEstablished ?? ""),
    totalRooms:     String(initialData.totalRooms      ?? ""),
    // Location
    address:        String(initialData.address         ?? ""),
    city:           String(initialData.city            ?? ""),
    state:          String(initialData.state           ?? ""),
    country:        String(initialData.country         ?? ""),
    postalCode:     String(initialData.postalCode      ?? ""),
    // Contact
    phone:          String(initialData.phone           ?? ""),
    email:          String(initialData.email           ?? ""),
    website:        String(initialData.website         ?? ""),
    // Operations
    checkIn:        String(initialData.checkIn         ?? "14:00"),
    checkOut:       String(initialData.checkOut        ?? "12:00"),
    // About
    description:    String(initialData.description     ?? ""),
    uniquePoints:   String(initialData.uniquePoints    ?? ""),
    awards:         String(initialData.awards          ?? ""),
    // AI persona
    managerName:    String(initialData.managerName     ?? ""),
    managerTitle:   String(initialData.managerTitle    ?? "General Manager"),
    aiInstructions: String(initialData.aiInstructions  ?? ""),
  });

  const [amenities, setAmenities]   = useState<Record<string, boolean>>(parseAmenities);
  const [languages, setLanguages]   = useState<string[]>(parseLanguages);
  const [langInput, setLangInput]   = useState("");

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));
  const toggleAmenity = (key: string) => setAmenities(a => ({ ...a, [key]: !a[key] }));

  const addLanguage = () => {
    const lang = langInput.trim();
    if (lang && !languages.includes(lang)) setLanguages(l => [...l, lang]);
    setLangInput("");
  };

  const saveMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => settingsApi.update("business", data),
    onSuccess: () => {
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      toast.success("Operator profile saved — AI replies will now use this information");
      setTimeout(() => setSaved(false), 3000);
    },
    onError: () => toast.error("Failed to save operator profile"),
  });

  const handleSave = () => {
    saveMutation.mutate({
      ...form,
      amenities: JSON.stringify(amenities),
      languages: JSON.stringify(languages),
    });
  };

  const inputCls = "w-full px-3 py-2.5 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring placeholder:text-muted-foreground/40";

  return (
    <ReadOnlyLock>
    <div>
      <div className="mb-5">
        <h3 className="text-base font-semibold">Operator / Property Profile</h3>
        <p className="text-sm text-muted-foreground mt-0.5">
          All information entered here is fed directly to the AI when generating review replies, making responses more accurate and personalized.
        </p>
      </div>

      {/* AI usage banner */}
      <div className="flex gap-2 mb-5 p-3 rounded-lg bg-violet-50 dark:bg-violet-900/10 border border-violet-200 dark:border-violet-800">
        <Sparkles className="w-4 h-4 text-violet-500 flex-shrink-0 mt-0.5" />
        <p className="text-xs text-violet-700 dark:text-violet-400 leading-relaxed">
          The AI reads your property name, type, location, amenities, USPs, manager name, and custom instructions when drafting every reply. The more you fill in, the better the replies.
        </p>
      </div>

      <div className="space-y-4">

        {/* ── 1. Property Identity ── */}
        <ProfileCard title="Property Identity" icon={Building2}>
          <div className="space-y-0 mt-2">
            <FormField label="Property Name" description="Official name shown in AI replies and reports" required>
              <input value={form.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Grand Palace Hotel" className={inputCls} />
            </FormField>
            <FormField label="Property Type" description="Category of your establishment">
              <select value={form.propertyType} onChange={e => set("propertyType", e.target.value)} className={inputCls}>
                <option value="hotel">Hotel</option>
                <option value="resort">Resort</option>
                <option value="boutique_hotel">Boutique Hotel</option>
                <option value="bnb">Bed & Breakfast</option>
                <option value="guesthouse">Guesthouse</option>
                <option value="serviced_apartment">Serviced Apartments</option>
                <option value="hostel">Hostel</option>
                <option value="villa">Villa / Holiday Home</option>
                <option value="restaurant">Restaurant</option>
                <option value="cafe">Café / Coffee Shop</option>
                <option value="retail">Retail Store</option>
                <option value="clinic">Clinic / Healthcare</option>
                <option value="salon">Salon / Spa</option>
                <option value="other">Other</option>
              </select>
            </FormField>
            <FormField label="Star / Quality Rating" description="Official rating if applicable">
              <div className="flex gap-2">
                {["1","2","3","4","5"].map(s => (
                  <button
                    key={s}
                    onClick={() => set("starRating", form.starRating === s ? "" : s)}
                    className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-all ${
                      form.starRating === s ? "border-amber-400 bg-amber-50 dark:bg-amber-900/20 text-amber-600" : "border-border hover:bg-muted"
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 mx-auto ${form.starRating === s ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`} />
                    <span className="block text-xs mt-0.5">{s}★</span>
                  </button>
                ))}
              </div>
            </FormField>
            <FormField label="Tagline / Slogan" description="Your brand catchphrase — used in premium replies">
              <input value={form.tagline} onChange={e => set("tagline", e.target.value)} placeholder="e.g. Where every stay is a memory" className={inputCls} />
            </FormField>
            <div className="grid grid-cols-2 gap-3 py-4 border-b border-border">
              <FormField label="Year Established" description="When the property opened">
                <input value={form.yearEstablished} onChange={e => set("yearEstablished", e.target.value)} placeholder="e.g. 2005" type="number" className={inputCls} />
              </FormField>
              <FormField label="Total Rooms / Capacity" description="Number of rooms or seats">
                <input value={form.totalRooms} onChange={e => set("totalRooms", e.target.value)} placeholder="e.g. 120" type="number" className={inputCls} />
              </FormField>
            </div>
          </div>
        </ProfileCard>

        {/* ── 2. Location ── */}
        <ProfileCard title="Location & Address" icon={MapPin} defaultOpen={false}>
          <div className="space-y-0 mt-2">
            <FormField label="Street Address" description="Building number and street name">
              <input value={form.address} onChange={e => set("address", e.target.value)} placeholder="123 Hospitality Avenue" className={inputCls} />
            </FormField>
            <div className="grid grid-cols-2 gap-3 py-4 border-b border-border">
              <FormField label="City" description="">
                <input value={form.city} onChange={e => set("city", e.target.value)} placeholder="New Delhi" className={inputCls} />
              </FormField>
              <FormField label="State / Region" description="">
                <input value={form.state} onChange={e => set("state", e.target.value)} placeholder="Delhi" className={inputCls} />
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-3 py-4 border-b border-border">
              <FormField label="Country" description="">
                <input value={form.country} onChange={e => set("country", e.target.value)} placeholder="India" className={inputCls} />
              </FormField>
              <FormField label="Postal Code" description="">
                <input value={form.postalCode} onChange={e => set("postalCode", e.target.value)} placeholder="110001" className={inputCls} />
              </FormField>
            </div>
          </div>
        </ProfileCard>

        {/* ── 3. Contact ── */}
        <ProfileCard title="Contact Information" icon={Phone} defaultOpen={false}>
          <div className="space-y-0 mt-2">
            <FormField label="Phone Number" description="Primary business contact number">
              <input value={form.phone} onChange={e => set("phone", e.target.value)} placeholder="+91 98765 43210" className={inputCls} />
            </FormField>
            <FormField label="Business Email" description="Primary contact or reservations email">
              <input value={form.email} onChange={e => set("email", e.target.value)} placeholder="reservations@yourproperty.com" type="email" className={inputCls} />
            </FormField>
            <FormField label="Website" description="Your official website URL">
              <input value={form.website} onChange={e => set("website", e.target.value)} placeholder="https://www.yourproperty.com" className={inputCls} />
            </FormField>
            <div className="grid grid-cols-2 gap-3 py-4 border-b border-border last:border-0">
              <FormField label="Check-in Time" description="Standard guest check-in time">
                <input value={form.checkIn} onChange={e => set("checkIn", e.target.value)} type="time" className={inputCls} />
              </FormField>
              <FormField label="Check-out Time" description="Standard guest check-out time">
                <input value={form.checkOut} onChange={e => set("checkOut", e.target.value)} type="time" className={inputCls} />
              </FormField>
            </div>
          </div>
        </ProfileCard>

        {/* ── 4. About ── */}
        <ProfileCard title="About the Property" icon={FileText} defaultOpen={false}>
          <div className="space-y-0 mt-2">
            <FormField label="Property Description" description="Overview used by AI to describe your property in replies">
              <textarea
                value={form.description}
                onChange={e => set("description", e.target.value)}
                rows={4}
                placeholder="Nestled in the heart of the city, Grand Palace Hotel offers world-class hospitality with 120 elegantly appointed rooms…"
                className={`${inputCls} resize-none`}
              />
            </FormField>
            <FormField label="Unique Selling Points" description="What sets you apart — AI highlights these when relevant">
              <textarea
                value={form.uniquePoints}
                onChange={e => set("uniquePoints", e.target.value)}
                rows={3}
                placeholder="Panoramic Himalayan views, award-winning chef, personalised butler service for every guest…"
                className={`${inputCls} resize-none`}
              />
            </FormField>
            <FormField label="Awards & Recognitions" description="Certifications, awards, or notable features">
              <textarea
                value={form.awards}
                onChange={e => set("awards", e.target.value)}
                rows={2}
                placeholder="TripAdvisor Travellers Choice 2024, ISO 9001 Certified, 5-Star Rating by Ministry of Tourism…"
                className={`${inputCls} resize-none`}
              />
            </FormField>
          </div>
        </ProfileCard>

        {/* ── 5. Amenities ── */}
        <ProfileCard title="Amenities & Facilities" icon={Zap} defaultOpen={false}>
          <p className="text-xs text-muted-foreground mt-2 mb-4">Select all amenities you offer — the AI mentions these when guests praise or ask about facilities.</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {AMENITIES.map(({ key, label, icon: Icon }) => {
              const active = !!amenities[key];
              return (
                <button
                  key={key}
                  onClick={() => toggleAmenity(key)}
                  className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border-2 text-center transition-all ${
                    active ? "border-primary bg-primary/5 text-primary" : "border-border hover:border-muted-foreground/30 text-muted-foreground"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[11px] font-medium leading-tight">{label}</span>
                </button>
              );
            })}
          </div>
        </ProfileCard>

        {/* ── 6. AI Persona ── */}
        <ProfileCard title="AI Reply Persona" icon={Sparkles} defaultOpen={true}>
          <p className="text-xs text-muted-foreground mt-2 mb-1">These details control how the AI introduces itself and signs off in replies.</p>
          <div className="space-y-0">
            <FormField label="Manager / Owner Name" description="AI will sign replies with this name">
              <input value={form.managerName} onChange={e => set("managerName", e.target.value)} placeholder="e.g. Rajesh Sharma" className={inputCls} />
            </FormField>
            <FormField label="Manager Title" description="Title shown alongside the name in replies">
              <select value={form.managerTitle} onChange={e => set("managerTitle", e.target.value)} className={inputCls}>
                <option value="General Manager">General Manager</option>
                <option value="Operations Manager">Operations Manager</option>
                <option value="Guest Relations Manager">Guest Relations Manager</option>
                <option value="Owner">Owner</option>
                <option value="Director">Director</option>
                <option value="Team Manager">Team Manager</option>
                <option value="Front Desk Manager">Front Desk Manager</option>
              </select>
            </FormField>
            <FormField label="Languages Spoken" description="Languages the property serves in — AI may reference these">
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5 min-h-8">
                  {languages.map(lang => (
                    <span key={lang} className="inline-flex items-center gap-1 px-2.5 py-1 bg-primary/10 border border-primary/20 text-primary rounded-full text-xs font-medium">
                      {lang}
                      <button onClick={() => setLanguages(l => l.filter(x => x !== lang))} className="hover:text-red-500 transition-colors">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={langInput}
                    onChange={e => setLangInput(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && (e.preventDefault(), addLanguage())}
                    placeholder="Add language (press Enter)"
                    className={`${inputCls} flex-1`}
                  />
                  <button onClick={addLanguage} className="px-3 py-2 rounded-lg border border-border text-sm hover:bg-muted transition">Add</button>
                </div>
              </div>
            </FormField>
            <FormField label="Custom AI Instructions" description="Specific instructions the AI must follow in every reply — e.g. 'Never mention competitor hotels', 'Always invite guests to contact us at info@…'">
              <textarea
                value={form.aiInstructions}
                onChange={e => set("aiInstructions", e.target.value)}
                rows={4}
                placeholder="Always invite unhappy guests to contact reservations@hotel.com directly. Never mention competitor names. For reviews mentioning the restaurant, credit Chef Marco by name…"
                className={`${inputCls} resize-none`}
              />
            </FormField>
          </div>
        </ProfileCard>

      </div>

      <div className="flex justify-end pt-5">
        <SaveButton saving={saveMutation.isPending} saved={saved} onClick={handleSave} />
      </div>
    </div>
    </ReadOnlyLock>
  );
}


// ─── Section: QR Codes ─────────────────────────────────────────────────────────

interface ReviewQrCode {
  id: string;
  label: string;
  channel: string;
  url: string;
  auto: boolean;
  createdAt: string;
  updatedAt: string;
}

const QR_CHANNELS: { key: string; label: string }[] = [
  { key: "google",       label: "Google" },
  { key: "booking",      label: "Booking.com" },
  { key: "expedia",      label: "Expedia" },
  { key: "agoda",        label: "Agoda" },
  { key: "tripadvisor",  label: "TripAdvisor" },
  { key: "custom",       label: "Custom" },
];

function QrCodeCard({ entry, onDelete, deleting }: { entry: ReviewQrCode; onDelete: (id: string) => void; deleting: boolean }) {
  const [dataUrl, setDataUrl] = useState("");

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(entry.url, { width: 320, margin: 1 })
      .then((d) => { if (!cancelled) setDataUrl(d); })
      .catch(() => { if (!cancelled) setDataUrl(""); });
    return () => { cancelled = true; };
  }, [entry.url]);

  const channelLabel = QR_CHANNELS.find((c) => c.key === entry.channel)?.label ?? entry.channel;
  const fileName = `${entry.label.trim().replace(/\s+/g, "-").toLowerCase() || "review"}-qr.png`;

  return (
    <div className="border border-border rounded-xl p-4 flex flex-col items-center gap-3 bg-background">
      <div className="w-full flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-semibold text-foreground truncate">{entry.label}</p>
            {entry.auto && (
              <span title="Auto-generated from your property setup — always kept up to date, can't be edited or deleted" className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 px-1.5 py-0.5 rounded-full flex-shrink-0">
                <Shield className="w-2.5 h-2.5" /> Auto
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{channelLabel}</p>
        </div>
        {!entry.auto && (
          <button
            onClick={() => onDelete(entry.id)}
            disabled={deleting}
            title="Delete"
            className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-muted-foreground hover:text-red-600 transition disabled:opacity-50 flex-shrink-0"
          >
            {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
          </button>
        )}
      </div>

      {dataUrl ? (
        <img src={dataUrl} alt={`QR code for ${entry.label}`} className="w-40 h-40 rounded-lg border border-border" />
      ) : (
        <div className="w-40 h-40 rounded-lg bg-muted animate-pulse" />
      )}

      <p className="text-[11px] text-muted-foreground break-all text-center line-clamp-2">{entry.url}</p>

      <div className="flex gap-2 w-full">
        <a
          href={dataUrl || undefined}
          download={fileName}
          className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-border text-xs font-medium hover:bg-muted transition ${!dataUrl ? "pointer-events-none opacity-50" : ""}`}
        >
          <Download className="w-3.5 h-3.5" /> Download
        </a>
        <button
          onClick={() => { navigator.clipboard.writeText(entry.url); toast.success("Link copied"); }}
          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-border text-xs font-medium hover:bg-muted transition"
        >
          <Copy className="w-3.5 h-3.5" /> Copy Link
        </button>
      </div>
    </div>
  );
}

function QrCodesSettings({ googlePlaceId }: { googlePlaceId: string }) {
  const queryClient = useQueryClient();

  const { data: codes, isLoading } = useQuery({
    queryKey: ["review-qr-codes"],
    queryFn: () => reviewQrApi.list().then((r) => r.data.data as ReviewQrCode[]),
    staleTime: 30_000,
  });

  const [label, setLabel]     = useState("");
  const [channel, setChannel] = useState("google");
  const [url, setUrl]         = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const suggestedGoogleUrl = googlePlaceId ? `https://search.google.com/local/writereview?placeid=${googlePlaceId}` : "";

  const createMutation = useMutation({
    mutationFn: () => reviewQrApi.create({ label: label.trim(), channel, url: url.trim() }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["review-qr-codes"] });
      setLabel("");
      setUrl("");
      toast.success("QR code saved");
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || "Failed to save — check the URL is valid"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => reviewQrApi.remove(id),
    onMutate: (id) => setDeletingId(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["review-qr-codes"] });
      toast.success("QR code removed");
    },
    onError: () => toast.error("Failed to remove"),
    onSettled: () => setDeletingId(null),
  });

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold mb-1 flex items-center gap-2"><QrCode className="w-4.5 h-4.5" /> Review QR Codes</h3>
        <p className="text-sm text-muted-foreground">
          Your Google and TripAdvisor review QR codes are generated automatically from your property setup — nothing to set up here, they never expire, and they can't be edited or removed from this account. Add QR codes for other channels or custom links manually below.
        </p>
        {!googlePlaceId && (
          <p className="text-xs text-amber-600 dark:text-amber-400 mt-1.5">
            No Google Place ID on file yet — once your Super Admin sets one in Google API Keys, the Google review QR code appears here automatically.
          </p>
        )}
      </div>

      <div className="p-4 rounded-xl border border-dashed border-border bg-muted/30 space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <FormField label="Label">
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Front Desk Google Review"
              className="w-full px-3 py-2.5 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </FormField>
          <FormField label="Channel">
            <select
              value={channel}
              onChange={(e) => {
                const next = e.target.value;
                setChannel(next);
                if (next === "google" && !url && suggestedGoogleUrl) setUrl(suggestedGoogleUrl);
              }}
              className="w-full px-3 py-2.5 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {QR_CHANNELS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </FormField>
        </div>
        <FormField label="Review page URL" description={channel === "google" && suggestedGoogleUrl ? "Auto-filled from your Google Place ID — edit if needed." : "Paste the direct link guests should land on to leave a review."}>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…"
            className="w-full px-3 py-2.5 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-ring font-mono"
          />
        </FormField>
        <div className="flex justify-end">
          <button
            onClick={() => createMutation.mutate()}
            disabled={!label.trim() || !url.trim() || createMutation.isPending}
            className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 transition"
          >
            {createMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Add QR Code
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-72 rounded-xl bg-muted/30 animate-pulse" />)}
        </div>
      ) : !codes || codes.length === 0 ? (
        <div className="text-center py-10 text-sm text-muted-foreground">No QR codes yet — add your first review link above.</div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {codes.map((c) => (
            <QrCodeCard key={c.id} entry={c} onDelete={(id) => deleteMutation.mutate(id)} deleting={deletingId === c.id} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SettingsPage() {
  const [activeSection, setActiveSection] = useState<Section>("integration");

  const { data: allSettings, isLoading } = useQuery({
    queryKey: ["settings"],
    queryFn: () => settingsApi.get().then((r) => r.data.data as Record<Section, Record<string, unknown>>),
    retry: 1,
    staleTime: 30_000,
  });

  const sectionData = allSettings?.[activeSection] ?? {};

  const renderSection = () => {
    if (activeSection === "integration") return <IntegrationSection />;
    // QR Codes has its own independent data fetch — no need to wait on the
    // bulk settings query, though it does use `allSettings.google.placeId`
    // (once loaded) to suggest a Google review link.
    if (activeSection === "qrcodes") return <QrCodesSettings googlePlaceId={String(allSettings?.google?.placeId ?? "")} />;
    if (isLoading) return <SectionSkeleton />;
    switch (activeSection) {
      case "google":        return <GoogleSettings        initialData={sectionData} />;
      case "openai":        return <OpenAISettings        initialData={sectionData} />;
      case "business":      return <BusinessSettings      initialData={sectionData} />;
      default:              return <IntegrationSection />;
    }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <h2 className="text-2xl font-bold text-foreground">Settings</h2>
        <p className="text-sm text-muted-foreground">Configure your integrations, API keys, and account preferences</p>
      </div>

      <div className="flex items-center gap-2 px-3 py-2 bg-green-50 dark:bg-green-900/10 border border-green-200 dark:border-green-800 rounded-lg w-fit">
        <Shield className="w-4 h-4 text-green-500" />
        <span className="text-xs font-medium text-green-700 dark:text-green-400">All API keys are encrypted at rest in SQL Server</span>
      </div>

      <div className="flex flex-col lg:flex-row gap-5">
        {/* Sidebar nav */}
        <aside className="lg:w-64 flex-shrink-0">
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            {sections.map((section) => {
              const Icon = section.icon;
              const isActive = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  onClick={() => setActiveSection(section.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-all border-b border-border last:border-0 ${
                    isActive ? "bg-primary text-primary-foreground" : "hover:bg-muted text-foreground"
                  }`}
                >
                  <Icon className="w-4 h-4 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{section.label}</p>
                    {!isActive && <p className="text-xs opacity-60 truncate">{section.description}</p>}
                  </div>
                  <ChevronRight className={`w-4 h-4 flex-shrink-0 transition-transform ${isActive ? "" : "opacity-40"}`} />
                </button>
              );
            })}
          </div>
        </aside>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <motion.div
            key={activeSection}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-card border border-border rounded-xl p-6"
          >
            {renderSection()}
          </motion.div>
        </div>
      </div>
    </div>
  );
}
