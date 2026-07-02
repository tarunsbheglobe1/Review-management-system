"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Building2, Sliders, Key, CheckCircle2,
  ChevronLeft, ChevronRight, Loader2, Search,
} from "lucide-react";
import { superAdminApi } from "@/lib/api";
import { toast } from "sonner";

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
                active ? "bg-slate-800 border-violet-500" :
                         "bg-slate-800 border-slate-600"
              }`}>
                {done
                  ? <CheckCircle2 className="w-4 h-4 text-white" />
                  : <Icon className={`w-4 h-4 ${active ? "text-violet-400" : "text-slate-500"}`} />
                }
              </div>
              <span className={`text-[10px] font-medium ${active ? "text-violet-400" : done ? "text-slate-300" : "text-slate-500"}`}>
                {s.label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`flex-1 h-[2px] mb-4 mx-1 transition-colors ${done ? "bg-violet-600" : "bg-slate-700"}`} />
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
      <label className="block text-xs font-medium text-slate-400 mb-1.5">{label}</label>
      {children}
    </div>
  );
}

const inputCls  = "w-full px-4 py-2.5 bg-slate-800 border border-slate-600 rounded-xl text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500/40 focus:border-violet-500/50 transition";
const selectCls = inputCls;

// ── Google Places search component ────────────────────────────────────────────
interface Prediction { placeId: string; mainText: string; secondaryText: string; }

function PlaceSearch({ onSelect }: { onSelect: (d: any) => void }) {
  const [q, setQ]             = useState("");
  const [results, setResults] = useState<Prediction[]>([]);
  const [loading, setLoading] = useState(false);
  const [filling, setFilling] = useState(false);
  const [open, setOpen]       = useState(false);
  const ref   = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const search = useCallback((val: string) => {
    clearTimeout(timer.current);
    if (!val.trim()) { setResults([]); setOpen(false); return; }
    timer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await superAdminApi.searchPlace(val);
        setResults(res.data.data || []);
        setOpen(true);
      } catch {
        toast.error("Place search failed — set Google Places API Key in SuperAdmin Settings → Google");
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 400);
  }, []);

  const pick = async (p: Prediction) => {
    setQ(p.mainText);
    setOpen(false);
    setFilling(true);
    try {
      const res = await superAdminApi.getPlaceDetails(p.placeId);
      onSelect(res.data.data);
      toast.success("Company details auto-filled from Google");
    } catch {
      toast.error("Could not fetch place details");
    } finally {
      setFilling(false);
    }
  };

  return (
    <div ref={ref} className="relative col-span-2 mb-1">
      <label className="block text-xs font-medium text-slate-400 mb-1.5">
        Search Property on Google <span className="text-violet-400 font-normal">(auto-fills details below)</span>
      </label>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
        <input
          value={q}
          onChange={e => { setQ(e.target.value); search(e.target.value); }}
          onFocus={() => results.length > 0 && setOpen(true)}
          className="w-full pl-10 pr-10 py-2.5 bg-slate-700 border border-violet-500/50 rounded-xl text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500/40 transition"
          placeholder="Type hotel or restaurant name to search Google…"
        />
        {(loading || filling) && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-violet-400" />
        )}
      </div>
      {open && results.length > 0 && (
        <div className="absolute z-50 top-full mt-1 w-full bg-slate-800 border border-slate-600 rounded-xl shadow-2xl overflow-hidden">
          {results.map(p => (
            <button
              key={p.placeId}
              type="button"
              onClick={() => pick(p)}
              className="w-full text-left px-4 py-3 hover:bg-slate-700 transition-colors border-b border-slate-700 last:border-0"
            >
              <p className="text-sm font-medium text-white">{p.mainText}</p>
              <p className="text-xs text-slate-400 mt-0.5">{p.secondaryText}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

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

  const toggleModule = (idx: number) =>
    setModules(m => m.map((mod, i) => i === idx ? { ...mod, enabled: !mod.enabled } : mod));

  const handleCreate = async () => {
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
        phone:       company.phone,
        website:     company.website,
        address:     company.address,
        city:        company.city,
        state:       company.state,
        country:     company.country,
        gstNumber:   company.gstNumber,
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
        <h1 className="text-2xl font-bold text-white">Create New Tenant</h1>
        <p className="text-sm text-slate-400 mt-1">Set up a new tenant account on the platform</p>
      </div>

      <StepBar current={step} />

      <div className="bg-slate-800 border border-slate-700 rounded-2xl p-8">

        {/* Step 1 — Company Info */}
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-white mb-4">Company Information</h2>
            <div className="grid grid-cols-2 gap-4">
              <PlaceSearch onSelect={d => setCompany(c => ({
                ...c,
                name:    d.name    || c.name,
                phone:   d.phone   || c.phone,
                website: d.website || c.website,
                address: d.address || c.address,
                city:    d.city    || c.city,
                state:   d.state   || c.state,
                country: d.country || c.country,
              }))} />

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
            <h2 className="text-lg font-semibold text-white mb-4">Enable Modules</h2>
            <div className="grid grid-cols-2 gap-3">
              {modules.map((m, i) => (
                <label key={m.module} className={`flex items-center justify-between p-4 rounded-xl border-2 cursor-pointer transition-all ${
                  m.enabled ? "border-violet-500/60 bg-violet-900/10" : "border-slate-600 bg-slate-700/30"
                }`}>
                  <span className="text-sm font-medium text-slate-200">{m.label}</span>
                  <div onClick={() => toggleModule(i)} className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${m.enabled ? "bg-violet-600" : "bg-slate-600"}`}>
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
            <h2 className="text-lg font-semibold text-white mb-4">Resource Limits</h2>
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
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-white mb-4">API Configuration <span className="text-sm text-slate-500 font-normal">(optional)</span></h2>
            <p className="text-sm text-slate-400">Provide the tenant's OpenAI API key to enable AI-powered review replies. Google OAuth credentials are configured platform-wide by the Super Admin.</p>
            <Field label="OpenAI API Key">
              <input type="password" className={inputCls} placeholder="sk-…" value={apis.openai_key} onChange={e => setApis(a => ({ ...a, openai_key: e.target.value }))} />
            </Field>
          </div>
        )}

        {/* Step 5 — Finish */}
        {step === 5 && (
          <div className="text-center py-6 space-y-4">
            <div className="w-16 h-16 mx-auto rounded-full bg-green-900/30 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8 text-green-400" />
            </div>
            <h2 className="text-xl font-bold text-white">Tenant Created!</h2>
            <p className="text-slate-400 text-sm max-w-sm mx-auto">
              The tenant account has been successfully created. Share the credentials below with the owner.
            </p>
            {created && (
              <div className="bg-slate-900 border border-slate-700 rounded-xl p-5 text-left space-y-3 max-w-sm mx-auto">
                <div>
                  <p className="text-xs text-slate-500 mb-0.5">Business</p>
                  <p className="text-white font-medium">{created.business?.name}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-0.5">Owner Email</p>
                  <p className="text-white font-mono">{created.owner?.email}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-0.5">Temporary Password</p>
                  <p className="text-amber-400 font-mono text-sm bg-amber-900/20 px-3 py-1.5 rounded-lg border border-amber-700/40">{created.generatedPassword}</p>
                </div>
                <p className="text-xs text-slate-500">⚠️ Share this password securely — it will not be shown again.</p>
              </div>
            )}
            <div className="flex gap-3 justify-center pt-2">
              <button onClick={() => router.push("/superadmin/tenants")} className="px-5 py-2 text-sm font-semibold bg-slate-700 hover:bg-slate-600 text-white rounded-xl transition">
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
            className="flex items-center gap-2 px-5 py-2 text-sm text-slate-400 hover:text-white bg-slate-800 border border-slate-700 rounded-xl transition disabled:opacity-30">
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
