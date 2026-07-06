"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2, Sliders, Key, CheckCircle2,
  ChevronLeft, ChevronRight, Loader2,
} from "lucide-react";
import { superAdminApi } from "@/lib/api";
import { toast } from "sonner";
import { PlaceSearch } from "@/components/superadmin/PlaceSearch";

// ── Step definitions ──────────────────────────────────────────────────────────
const STEPS = [
  { id: 1, label: "Company Info", icon: Building2   },
  { id: 2, label: "Modules",      icon: Sliders     },
  { id: 3, label: "Limits",       icon: Sliders     },
  { id: 4, label: "API Config",   icon: Key         },
  { id: 5, label: "Finish",       icon: CheckCircle2 },
];

const DEFAULT_MODULES = [
  { module: "reviews",       label: "Reviews",        enabled: true  },
  { module: "ai_replies",    label: "AI Replies",     enabled: true  },
  { module: "analytics",     label: "Analytics",      enabled: true  },
  { module: "notifications", label: "Notifications",  enabled: true  },
  { module: "google_review", label: "Google Review",  enabled: true  },
  { module: "properties",    label: "Multi-Property", enabled: false },
];

// ── Shared UI helpers ─────────────────────────────────────────────────────────
function StepBar({ current }: { current: number }) {
  return (
    <div className="flex items-center gap-0">
      {STEPS.map((s, i) => {
        const Icon   = s.icon;
        const done   = s.id < current;
        const active = s.id === current;
        return (
          <div key={s.id} className="flex items-center flex-1 last:flex-none">
            <div className={`flex flex-col items-center gap-1 ${i !== 0 ? "flex-1" : ""}`}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-all ${
                done   ? "bg-violet-600 border-violet-600" :
                active ? "bg-white dark:bg-slate-800 border-violet-500" :
                         "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600"
              }`}>
                {done
                  ? <CheckCircle2 className="w-4 h-4 text-white" />
                  : <Icon className={`w-4 h-4 ${active ? "text-violet-400" : "text-slate-400 dark:text-slate-500"}`} />
                }
              </div>
              <span className={`text-[10px] font-medium ${active ? "text-violet-400" : done ? "text-slate-600 dark:text-slate-300" : "text-slate-400 dark:text-slate-500"}`}>
                {s.label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`flex-1 h-[2px] mb-4 mx-1 transition-colors ${done ? "bg-violet-600" : "bg-slate-100 dark:bg-slate-700"}`} />
            )}
          </div>
        );
      })}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{label}</label>
      {children}
    </div>
  );
}

const inputCls  = "w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500/40 focus:border-violet-500/50 transition";
const selectCls = inputCls;

// ── Page ─────────────────────────────────────────────────────────────────────
export default function NewTenantPage() {
  const router = useRouter();
  const [step, setStep]       = useState(1);
  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState<any>(null);

  // Step 1 — Company Info
  const [company, setCompany] = useState({
    name: "", ownerName: "", email: "", phone: "", website: "",
    address: "", city: "", state: "", country: "IN",
    gstNumber: "", timezone: "Asia/Kolkata", currency: "INR", language: "en",
    placeId: "", bookingHotelId: "",
  });

  // Step 2 — Modules
  const [modules, setModules] = useState(DEFAULT_MODULES);

  // Step 3 — Limits
  const [limits, setLimits] = useState({
    maxHotels: 1, maxUsers: 5, maxRooms: 100, maxBookings: 500,
    storageLimit: 5120, apiCallsLimit: 10000, maxAiTokens: 50000,
  });

  // Step 4 — API Config
  const [apis, setApis] = useState({ openai_key: "" });

  // Owner password (optional — auto-generated if left blank)
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const toggleModule = (idx: number) =>
    setModules(m => m.map((mod, i) => i === idx ? { ...mod, enabled: !mod.enabled } : mod));

  const handleCreate = async () => {
    if (password && password.length < 8) {
      setPasswordError("Password must be at least 8 characters");
      return;
    }
    setLoading(true);
    try {
      const enabledModules = modules.filter(m => m.enabled).map(m => m.module);
      const apiList = apis.openai_key
        ? [{ provider: "openai", isEnabled: true, credentials: { apiKey: apis.openai_key } }]
        : [];
      const payload = {
        companyName: company.name,
        ownerName:   company.ownerName,
        email:       company.email,
        ...(password ? { password } : {}),
        phone:       company.phone,
        website:     company.website,
        address:     company.address,
        city:        company.city,
        state:       company.state,
        country:     company.country,
        gstNumber:   company.gstNumber,
        placeId:     company.placeId,
        bookingHotelId: company.bookingHotelId,
        timezone:    company.timezone,
        currency:    company.currency,
        language:    company.language,
        plan:        "trial",
        trialDays:   14,
        modules:     enabledModules,
        ...limits,
        apis:        apiList,
      };
      const res = await superAdminApi.createTenant(payload);
      setCreated(res.data.data);
      setStep(5);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Failed to create tenant");
    } finally {
      setLoading(false);
    }
  };

  const canNext = () => {
    if (step === 1) return company.name.trim() && company.ownerName.trim() && company.email.trim();
    return true;
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Create New Tenant</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Set up a new tenant account on the platform</p>
      </div>

      <StepBar current={step} />

      <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl p-8">

        {/* Step 1 — Company Info */}
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">Company Information</h2>
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2 mb-1">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Search Property on Google <span className="text-violet-400 font-normal">(auto-fills details below)</span>
                </label>
                <PlaceSearch onSelect={d => {
                  setCompany(c => ({
                    ...c,
                    name:    d.name    || c.name,
                    phone:   d.phone   || c.phone,
                    website: d.website || c.website,
                    address: d.address || c.address,
                    city:    d.city    || c.city,
                    state:   d.state   || c.state,
                    country: d.country || c.country,
                    placeId: d.placeId || c.placeId,
                  }));
                  toast.success("Company details auto-filled from Google");
                }} />
              </div>

              {company.placeId && (
                <div className="col-span-2 -mt-2 flex items-center gap-2 text-xs text-violet-600 dark:text-violet-400">
                  <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
                  Google Place ID captured — this tenant's reviews will sync from this exact listing.
                </div>
              )}

              <div className="col-span-2">
                <Field label="Booking.com Hotel ID (optional)">
                  <input className={inputCls} placeholder="e.g. 1234567890" value={company.bookingHotelId} onChange={e => setCompany(c => ({ ...c, bookingHotelId: e.target.value }))} />
                </Field>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                  Uses the platform's default machine account (Global Settings → Booking.com). Leave blank to add this later from the tenant's own Booking.com configuration screen.
                </p>
              </div>

              <Field label="Business Name *">
                <input className={inputCls} placeholder="Grand Palace Hotel" value={company.name} onChange={e => setCompany(c => ({ ...c, name: e.target.value }))} />
              </Field>
              <Field label="Owner Name *">
                <input className={inputCls} placeholder="Rajesh Kumar" value={company.ownerName} onChange={e => setCompany(c => ({ ...c, ownerName: e.target.value }))} />
              </Field>
              <Field label="Owner Email *">
                <input type="email" className={inputCls} placeholder="owner@hotel.com" value={company.email} onChange={e => setCompany(c => ({ ...c, email: e.target.value }))} />
              </Field>
              <Field label="Phone">
                <input className={inputCls} placeholder="+91 98765 43210" value={company.phone} onChange={e => setCompany(c => ({ ...c, phone: e.target.value }))} />
              </Field>
              <Field label="Website">
                <input className={inputCls} placeholder="https://hotel.com" value={company.website} onChange={e => setCompany(c => ({ ...c, website: e.target.value }))} />
              </Field>
            </div>
            <Field label="Address">
              <input className={inputCls} placeholder="123 Main Street" value={company.address} onChange={e => setCompany(c => ({ ...c, address: e.target.value }))} />
            </Field>
            <div className="grid grid-cols-3 gap-4">
              <Field label="City">
                <input className={inputCls} placeholder="Mumbai" value={company.city} onChange={e => setCompany(c => ({ ...c, city: e.target.value }))} />
              </Field>
              <Field label="State">
                <input className={inputCls} placeholder="Maharashtra" value={company.state} onChange={e => setCompany(c => ({ ...c, state: e.target.value }))} />
              </Field>
              <Field label="Country">
                <select className={selectCls} value={company.country} onChange={e => setCompany(c => ({ ...c, country: e.target.value }))}>
                  <option value="IN">India</option>
                  <option value="US">United States</option>
                  <option value="GB">United Kingdom</option>
                  <option value="AE">UAE</option>
                  <option value="SG">Singapore</option>
                  <option value="AU">Australia</option>
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <Field label="Timezone">
                <select className={selectCls} value={company.timezone} onChange={e => setCompany(c => ({ ...c, timezone: e.target.value }))}>
                  <option value="Asia/Kolkata">IST (Asia/Kolkata)</option>
                  <option value="UTC">UTC</option>
                  <option value="America/New_York">EST</option>
                  <option value="America/Los_Angeles">PST</option>
                  <option value="Europe/London">GMT</option>
                  <option value="Asia/Dubai">GST (Dubai)</option>
                  <option value="Asia/Singapore">SGT</option>
                </select>
              </Field>
              <Field label="Currency">
                <select className={selectCls} value={company.currency} onChange={e => setCompany(c => ({ ...c, currency: e.target.value }))}>
                  <option value="INR">INR ₹</option>
                  <option value="USD">USD $</option>
                  <option value="GBP">GBP £</option>
                  <option value="AED">AED د.إ</option>
                  <option value="SGD">SGD $</option>
                </select>
              </Field>
              <Field label="GST Number">
                <input className={inputCls} placeholder="29AABCT1332L1ZQ" value={company.gstNumber} onChange={e => setCompany(c => ({ ...c, gstNumber: e.target.value }))} />
              </Field>
            </div>
          </div>
        )}

        {/* Step 2 — Modules */}
        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">Enable Modules</h2>
            <div className="grid grid-cols-2 gap-3">
              {modules.map((m, i) => (
                <label key={m.module} className={`flex items-center justify-between p-4 rounded-xl border-2 cursor-pointer transition-all ${
                  m.enabled ? "border-violet-500/60 bg-violet-900/10" : "border-slate-300 dark:border-slate-600 bg-slate-100/30 dark:bg-slate-700/30"
                }`}>
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{m.label}</span>
                  <div onClick={() => toggleModule(i)} className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${m.enabled ? "bg-violet-600" : "bg-slate-300 dark:bg-slate-600"}`}>
                    <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${m.enabled ? "translate-x-5" : "translate-x-0.5"}`} />
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Step 3 — Limits */}
        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">Resource Limits</h2>
            <div className="grid grid-cols-2 gap-4">
              {(Object.entries(limits) as [keyof typeof limits, number][]).map(([key, val]) => (
                <Field key={key} label={key.replace(/([A-Z])/g, " $1").replace(/^./, s => s.toUpperCase())}>
                  <input type="number" min={0} className={inputCls} value={val}
                    onChange={e => setLimits(l => ({ ...l, [key]: Number(e.target.value) }))} />
                </Field>
              ))}
            </div>
          </div>
        )}

        {/* Step 4 — API Config */}
        {step === 4 && (
          <div className="space-y-6">
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">Owner Login</h2>
              <Field label="Owner Password">
                <input
                  type="password"
                  className={inputCls}
                  placeholder="Leave blank to auto-generate a secure password"
                  value={password}
                  onChange={e => { setPassword(e.target.value); setPasswordError(""); }}
                />
                {passwordError
                  ? <p className="text-xs text-red-400 mt-1.5">{passwordError}</p>
                  : <p className="text-xs text-slate-400 dark:text-slate-500 mt-1.5">Optional — minimum 8 characters. If left blank, a random password is generated and shown once after creation.</p>
                }
              </Field>
            </div>
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">API Configuration <span className="text-sm text-slate-400 dark:text-slate-500 font-normal">(optional)</span></h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">Provide the tenant's OpenAI API key to enable AI-powered review replies. Google OAuth credentials are configured platform-wide by the Super Admin.</p>
              <Field label="OpenAI API Key">
                <input type="password" className={inputCls} placeholder="sk-…" value={apis.openai_key} onChange={e => setApis(a => ({ ...a, openai_key: e.target.value }))} />
              </Field>
            </div>
          </div>
        )}

        {/* Step 5 — Finish */}
        {step === 5 && (
          <div className="text-center py-6 space-y-4">
            <div className="w-16 h-16 mx-auto rounded-full bg-green-900/30 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8 text-green-400" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Tenant Created!</h2>
            <p className="text-slate-500 dark:text-slate-400 text-sm max-w-sm mx-auto">
              The tenant account has been successfully created. Share the credentials below with the owner.
            </p>
            {created && (
              <div className="bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-700 rounded-xl p-5 text-left space-y-3 max-w-sm mx-auto">
                <div>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mb-0.5">Business</p>
                  <p className="text-slate-900 dark:text-white font-medium">{created.business?.name}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mb-0.5">Owner Email</p>
                  <p className="text-slate-900 dark:text-white font-mono">{created.owner?.email}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mb-0.5">{password ? "Password" : "Temporary Password"}</p>
                  <p className="text-amber-700 bg-amber-100 border-amber-300 dark:text-amber-400 dark:bg-amber-900/20 dark:border-amber-700/40 font-mono text-sm px-3 py-1.5 rounded-lg border">
                    {created.generatedPassword}
                  </p>
                </div>
                <p className="text-xs text-slate-400 dark:text-slate-500">⚠️ Share this password securely — it will not be shown again.</p>
              </div>
            )}
            <div className="flex gap-3 justify-center pt-2">
              <button onClick={() => router.push("/superadmin/tenants")} className="px-5 py-2 text-sm font-semibold bg-slate-100 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-900 dark:text-white rounded-xl transition">
                Back to Tenants
              </button>
              {created?.business?.id && (
                <button onClick={() => router.push(`/superadmin/tenants/${created.business.id}`)} className="px-5 py-2 text-sm font-semibold bg-violet-600 hover:bg-violet-700 text-white rounded-xl transition">
                  View Tenant
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Nav Buttons */}
      {step < 5 && (
        <div className="flex justify-between">
          <button disabled={step === 1} onClick={() => setStep(s => s - 1)}
            className="flex items-center gap-2 px-5 py-2 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl transition disabled:opacity-30">
            <ChevronLeft className="w-4 h-4" /> Back
          </button>
          {step < 4 ? (
            <button disabled={!canNext()} onClick={() => setStep(s => s + 1)}
              className="flex items-center gap-2 px-5 py-2 text-sm font-semibold bg-violet-600 hover:bg-violet-700 text-white rounded-xl transition disabled:opacity-40">
              Next <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button onClick={handleCreate} disabled={loading}
              className="flex items-center gap-2 px-6 py-2 text-sm font-semibold bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white rounded-xl transition disabled:opacity-50 shadow">
              {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Creating…</> : <><CheckCircle2 className="w-4 h-4" /> Create Tenant</>}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
