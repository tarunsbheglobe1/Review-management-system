"use client";

import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Settings, Save, Loader2, RefreshCw, Eye, EyeOff, CheckCircle2 } from "lucide-react";
import { superAdminApi } from "@/lib/api";
import { toast } from "sonner";

const SECTIONS = [
  { id: "general",     label: "General"     },
  { id: "security",    label: "Security"    },
  { id: "google",      label: "Google OAuth"},
  { id: "bookingcom",  label: "Booking.com"},
  { id: "expedia",     label: "Expedia"     },
  { id: "agoda",       label: "Agoda"       },
  { id: "tripadvisor", label: "TripAdvisor" },
  { id: "ai",          label: "AI Settings" },
  { id: "branding",    label: "Branding"    },
  { id: "billing",     label: "Billing"     },
  { id: "maintenance", label: "Maintenance" },
];

const SECTION_FIELDS: Record<string, { key: string; label: string; type?: string; placeholder?: string }[]> = {
  general: [
    { key: "platformName",    label: "Platform Name",         placeholder: "eGlobe Reviews"   },
    { key: "supportEmail",    label: "Support Email",         placeholder: "support@eglobe.com" },
    { key: "supportPhone",    label: "Support Phone",         placeholder: "+91 98765 00000"   },
    { key: "defaultTimezone", label: "Default Timezone",      placeholder: "Asia/Kolkata"      },
    { key: "defaultCurrency", label: "Default Currency",      placeholder: "INR"               },
    { key: "defaultLanguage", label: "Default Language",      placeholder: "en"                },
  ],
  security: [
    { key: "maxLoginAttempts",     label: "Max Login Attempts",    placeholder: "5"  },
    { key: "lockoutMinutes",       label: "Lockout Duration (min)", placeholder: "30" },
    { key: "sessionTimeoutHours",  label: "Session Timeout (hrs)", placeholder: "24" },
    { key: "requireMfa",           label: "Require MFA",           placeholder: "false" },
    { key: "ipWhitelistEnabled",   label: "IP Whitelist Enabled",  placeholder: "false" },
  ],
  google: [
    { key: "clientId",     label: "Google OAuth Client ID",     placeholder: "xxxx.apps.googleusercontent.com" },
    { key: "clientSecret", label: "Google OAuth Client Secret", type: "password", placeholder: "GOCSPX-…" },
    { key: "callbackUrl",  label: "OAuth Callback URL",         placeholder: "https://yourapp.com/api/google/callback" },
    { key: "apiKey",       label: "Google Places API Key",      type: "password", placeholder: "AIzaSy…" },
  ],
  bookingcom: [
    { key: "clientId",     label: "Client ID (token-based auth)",     placeholder: "e.g. 922B223E-7777-11F1-965A-30C2A929383C" },
    { key: "clientSecret", label: "Client Secret (token-based auth)", type: "password", placeholder: "Enter client secret" },
    { key: "username",     label: "Machine Account Username (legacy Basic auth)", placeholder: "Enter username" },
    { key: "password",     label: "Machine Account Password (legacy Basic auth)", type: "password", placeholder: "Enter password" },
  ],
  expedia: [
    { key: "apiKey",    label: "Username (OAuth2 client ID, e.g. \"EQC...\")", placeholder: "EQC..." },
    { key: "apiSecret", label: "Password (OAuth2 client secret)", type: "password", placeholder: "Enter Expedia API password" },
  ],
  agoda: [
    { key: "baseUrl",    label: "API Base URL",                      placeholder: "https://your-agoda-feed-domain.example" },
    { key: "authMode",   label: "Auth Mode (\"apikey\" or \"token\")", placeholder: "apikey" },
    { key: "apiKey",     label: "API Key (used when Auth Mode = apikey)", type: "password", placeholder: "Enter Agoda API key" },
    { key: "token",      label: "Token (used when Auth Mode = token)",    type: "password", placeholder: "Enter Agoda token" },
    { key: "siteId",     label: "Site ID (required when Auth Mode = token)", placeholder: "Enter Agoda site ID" },
    { key: "languageId", label: "Review Language ID (mlanguage_id)", placeholder: "1" },
  ],
  tripadvisor: [
    { key: "apiKey",   label: "Terra API Key", type: "password", placeholder: "Enter TripAdvisor Terra API key" },
    { key: "language", label: "Review Language",  placeholder: "en" },
  ],
  ai: [
    { key: "provider",        label: "AI Provider",        placeholder: "openai"              },
    { key: "model",           label: "Model",              placeholder: "gpt-4o-mini"         },
    { key: "apiKey",          label: "API Key",            type: "password", placeholder: "sk-…" },
    { key: "maxTokens",       label: "Max Tokens",         placeholder: "500"                 },
    { key: "temperature",     label: "Temperature",        placeholder: "0.7"                 },
    { key: "globalRateLimit", label: "Global Rate Limit/min", placeholder: "100"              },
  ],
  branding: [
    { key: "logoUrl",     label: "Logo URL",     placeholder: "https://…/logo.png" },
    { key: "primaryColor",label: "Primary Color", placeholder: "#7C3AED"           },
    { key: "faviconUrl",  label: "Favicon URL",  placeholder: "https://…/fav.ico"  },
    { key: "appName",     label: "App Name",     placeholder: "eGlobe Reviews"     },
  ],
  billing: [
    { key: "currency",      label: "Billing Currency", placeholder: "USD"              },
    { key: "taxRate",       label: "Tax Rate (%)",     placeholder: "18"               },
    { key: "trialDays",     label: "Default Trial Days", placeholder: "14"             },
    { key: "gatewayKey",    label: "Payment Gateway Key", type: "password", placeholder: "rzp_live_…" },
  ],
  maintenance: [
    { key: "enabled",    label: "Maintenance Mode", placeholder: "false"                          },
    { key: "message",    label: "Message",          placeholder: "We are under maintenance…"       },
    { key: "allowedIps", label: "Allowed IPs",      placeholder: "127.0.0.1,::1 (comma-separated)" },
  ],
};

const MASKED_SENTINEL = "***masked***";

function SettingField({ label, value, onChange, type = "text", placeholder }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  const isSecret = type === "password";
  // The server sends this sentinel back for a secret that's already stored,
  // rather than the real value. Showing it verbatim (previously: literally
  // the text "***masked***" once you clicked the eye icon) reads as broken —
  // display the field as empty instead, with a "Saved" badge + hint, while
  // still letting an untouched field submit the sentinel unchanged so the
  // real stored value is never overwritten.
  const isMaskedSentinel = value === MASKED_SENTINEL;
  const displayValue = isMaskedSentinel ? "" : value;

  return (
    <div>
      <label className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
        {label}
        {isMaskedSentinel && (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 px-1.5 py-0.5 rounded-full">
            <CheckCircle2 className="w-2.5 h-2.5" /> Saved
          </span>
        )}
      </label>
      <div className="relative">
        <input
          type={isSecret && !show ? "password" : "text"}
          value={displayValue}
          onChange={e => onChange(e.target.value)}
          placeholder={isMaskedSentinel ? "●●●●●●●●●●●●●●●● (saved — leave blank to keep, or type to replace)" : placeholder}
          className={`w-full px-4 py-2.5 border rounded-xl text-sm transition focus:outline-none focus:ring-2 focus:ring-violet-500/40 pr-10 ${
            isMaskedSentinel
              ? "bg-emerald-50 dark:bg-emerald-900/10 border-emerald-300 dark:border-emerald-700 text-slate-900 dark:text-white placeholder-emerald-600/70 dark:placeholder-emerald-400/70"
              : "bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white placeholder-slate-300 dark:placeholder-slate-600"
          }`}
        />
        {isSecret && (
          <button type="button" onClick={() => setShow(s => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300">
            {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        )}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const [activeSection, setActiveSection] = useState("general");
  const [values, setValues] = useState<Record<string, Record<string, string>>>({});
  const [dirty, setDirty]   = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["sa-settings"],
    queryFn: async () => (await superAdminApi.getSettings()).data.data,
    // This is admin-edited config, not live data — a background refetch
    // (e.g. triggered by switching tabs to copy a credential and back,
    // exactly the workflow this page requires) must never silently
    // overwrite an in-progress, unsaved edit. Without this, that refetch
    // clobbers `values` back to the fetched (masked) state and resets
    // `dirty` to false, hiding the Save button — the edit looks like it
    // "didn't save" when it was actually just wiped before Save was clicked.
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (dirty) return; // never clobber an in-progress, unsaved edit
    if (data?.settings) {
      const bySection: Record<string, Record<string, string>> = {};
      Object.entries(data.settings).forEach(([section, fields]: [string, any]) => {
        if (typeof fields === "object" && fields !== null) {
          const flat: Record<string, string> = {};
          Object.entries(fields).forEach(([k, v]) => { flat[k] = String(v ?? ""); });
          bySection[section] = flat;
        }
      });
      setValues(bySection);
      setDirty(false);
    }
    // Intentionally only reacts to `data` changing — `dirty` is read as a
    // guard against the *current* render's value, not something this effect
    // should re-run for on its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const fields = SECTION_FIELDS[activeSection] ?? [];
      const sectionValues = values[activeSection] ?? {};
      const payload: Record<string, string> = {};
      fields.forEach(f => { payload[f.key] = sectionValues[f.key] ?? ""; });
      return superAdminApi.updateSettings(activeSection, payload);
    },
    onSuccess: () => { toast.success("Settings saved"); setDirty(false); refetch(); },
    onError:   () => toast.error("Failed to save settings"),
  });

  const handleChange = (key: string, val: string) => {
    setValues(v => ({ ...v, [activeSection]: { ...(v[activeSection] ?? {}), [key]: val } }));
    setDirty(true);
  };

  const fields = SECTION_FIELDS[activeSection] ?? [];
  const sectionValues = values[activeSection] ?? {};

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Global Settings</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Platform-wide configuration</p>
        </div>
        <button onClick={() => refetch()} className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <div className="flex gap-6">
        {/* Sidebar */}
        <div className="w-48 flex-shrink-0">
          <nav className="space-y-0.5">
            {SECTIONS.map(s => (
              <button key={s.id} onClick={() => setActiveSection(s.id)}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  activeSection === s.id
                    ? "bg-violet-600/20 text-violet-400 border border-violet-600/40"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800"
                }`}>
                {s.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Content */}
        <div className="flex-1 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl p-6">
          {isLoading ? (
            <div className="space-y-4">
              {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-12 rounded-xl bg-slate-100 dark:bg-slate-700 animate-pulse" />)}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">{SECTIONS.find(s => s.id === activeSection)?.label}</h2>
                {dirty && (
                  <button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}
                    className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-violet-600 hover:bg-violet-700 text-white rounded-xl transition disabled:opacity-50">
                    {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Save
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                {fields.map(f => (
                  <SettingField key={f.key} label={f.label} value={sectionValues[f.key] ?? ""} onChange={v => handleChange(f.key, v)}
                    type={f.type} placeholder={f.placeholder} />
                ))}
              </div>
              {dirty && (
                <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-700 flex justify-end">
                  <button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}
                    className="flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-violet-600 hover:bg-violet-700 text-white rounded-xl transition disabled:opacity-50 shadow">
                    {saveMutation.isPending ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</> : <><Save className="w-4 h-4" /> Save Changes</>}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
