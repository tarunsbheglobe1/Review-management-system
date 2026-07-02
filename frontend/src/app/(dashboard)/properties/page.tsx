"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  Building2, Plus, Pencil, Trash2, CheckCircle2, Loader2,
  MapPin, Phone, Mail, Globe, Star, ChevronDown, ChevronUp, X, Save, Search,
} from "lucide-react";
import { propertiesApi } from "@/lib/api";
import { toast } from "sonner";

interface Property {
  id: string;
  name: string;
  propertyType: string;
  starRating: string;
  address: string;
  city: string;
  state: string;
  country: string;
  phone: string;
  email: string;
  website: string;
  description: string;
  managerName: string;
  managerTitle: string;
  aiInstructions: string;
  createdAt: string;
}

const PROPERTY_TYPES = [
  { value: "hotel", label: "Hotel" },
  { value: "resort", label: "Resort" },
  { value: "boutique_hotel", label: "Boutique Hotel" },
  { value: "serviced_apartment", label: "Serviced Apartment" },
  { value: "guesthouse", label: "Guesthouse" },
  { value: "hostel", label: "Hostel" },
  { value: "villa", label: "Villa" },
  { value: "restaurant", label: "Restaurant" },
  { value: "cafe", label: "Café" },
  { value: "spa", label: "Spa" },
  { value: "other", label: "Other" },
];

const EMPTY_FORM = {
  name: "", propertyType: "hotel", starRating: "", address: "",
  city: "", state: "", country: "", phone: "", email: "", website: "",
  description: "", managerName: "", managerTitle: "", aiInstructions: "",
};

interface Prediction { placeId: string; description: string; mainText: string; secondaryText: string; }

function PlaceSearch({ onSelect }: { onSelect: (d: any) => void }) {
  const [q, setQ]               = useState("");
  const [results, setResults]   = useState<Prediction[]>([]);
  const [loading, setLoading]   = useState(false);
  const [filling, setFilling]   = useState(false);
  const [open, setOpen]         = useState(false);
  const ref = useRef<HTMLDivElement>(null);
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
        const res = await propertiesApi.searchPlace(val);
        setResults(res.data.data || []);
        setOpen(true);
      } catch {
        toast.error("Google search failed — make sure your Google API key is set in Settings → Google");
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
      const res = await propertiesApi.getPlaceDetails(p.placeId);
      onSelect(res.data.data);
      toast.success("Property details auto-filled from Google");
    } catch {
      toast.error("Could not fetch place details");
    } finally {
      setFilling(false);
    }
  };

  return (
    <div ref={ref} className="relative md:col-span-2 mb-1">
      <label className="block text-xs font-medium text-muted-foreground mb-1">
        Search on Google <span className="text-violet-500">(auto-fill details)</span>
      </label>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <input
          value={q}
          onChange={e => { setQ(e.target.value); search(e.target.value); }}
          onFocus={() => results.length > 0 && setOpen(true)}
          className="w-full pl-10 pr-10 py-2 rounded-xl border border-violet-400/50 bg-violet-50/5 text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 placeholder-muted-foreground"
          placeholder="Type hotel or restaurant name to search Google…"
        />
        {(loading || filling) && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-violet-500" />
        )}
      </div>
      {open && results.length > 0 && (
        <div className="absolute z-50 top-full mt-1 w-full bg-card border border-border rounded-xl shadow-xl overflow-hidden">
          {results.map(p => (
            <button
              key={p.placeId}
              type="button"
              onClick={() => pick(p)}
              className="w-full text-left px-4 py-3 hover:bg-accent transition-colors border-b border-border last:border-0"
            >
              <p className="text-sm font-medium text-foreground">{p.mainText}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{p.secondaryText}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function PropertiesPage() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["properties"],
    queryFn: async () => {
      const r = await propertiesApi.getAll();
      return r.data.data as { properties: Property[]; activeId: string | null };
    },
  });

  const properties = data?.properties ?? [];
  const activeId = data?.activeId ?? null;

  const createMutation = useMutation({
    mutationFn: (d: typeof form) => propertiesApi.create(d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["properties"] });
      toast.success("Property created");
      setShowForm(false);
      setForm({ ...EMPTY_FORM });
    },
    onError: () => toast.error("Failed to create property"),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, d }: { id: string; d: typeof form }) => propertiesApi.update(id, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["properties"] });
      toast.success("Property updated");
      setEditingId(null);
      setShowForm(false);
    },
    onError: () => toast.error("Failed to update property"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => propertiesApi.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["properties"] });
      toast.success("Property deleted");
      setDeletingId(null);
    },
    onError: () => toast.error("Failed to delete property"),
  });

  const activateMutation = useMutation({
    mutationFn: (id: string) => propertiesApi.activate(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["properties"] });
      qc.invalidateQueries({ queryKey: ["active-property"] });
      const name = properties.find(p => p.id === id)?.name ?? "Property";
      toast.success(`Switched to "${name}"`);
    },
    onError: () => toast.error("Failed to switch property"),
  });

  const openNew = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setShowForm(true);
  };

  const openEdit = (p: Property) => {
    setEditingId(p.id);
    setForm({
      name: p.name, propertyType: p.propertyType, starRating: p.starRating,
      address: p.address, city: p.city, state: p.state, country: p.country,
      phone: p.phone, email: p.email, website: p.website,
      description: p.description, managerName: p.managerName,
      managerTitle: p.managerTitle, aiInstructions: p.aiInstructions,
    });
    setShowForm(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { toast.error("Property name is required"); return; }
    if (editingId) updateMutation.mutate({ id: editingId, d: form });
    else createMutation.mutate(form);
  };

  const saving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Building2 className="w-6 h-6 text-violet-500" />
            Properties
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage your property profiles. The active property is used by AI when generating replies.
          </p>
        </div>
        <button
          onClick={openNew}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium transition-colors shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Add Property
        </button>
      </div>

      {/* Add / Edit Form */}
      <AnimatePresence>
        {showForm && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="bg-card border border-border rounded-2xl p-6 shadow-sm"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-foreground">
                {editingId ? "Edit Property" : "New Property"}
              </h2>
              <button
                onClick={() => { setShowForm(false); setEditingId(null); }}
                className="text-muted-foreground hover:text-foreground p-1 rounded-lg hover:bg-accent transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {!editingId && (
                  <PlaceSearch onSelect={d => setForm(f => ({
                    ...f,
                    name:         d.name         || f.name,
                    address:      d.address      || f.address,
                    phone:        d.phone        || f.phone,
                    website:      d.website      || f.website,
                    city:         d.city         || f.city,
                    state:        d.state        || f.state,
                    country:      d.country      || f.country,
                    propertyType: d.propertyType || f.propertyType,
                  }))} />
                )}
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Property Name *</label>
                  <input
                    value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                    placeholder="e.g. Grand Palace Hotel"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Address</label>
                  <input
                    value={form.address}
                    onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                    placeholder="123 Main Street"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Property Type</label>
                  <select
                    value={form.propertyType}
                    onChange={e => setForm(f => ({ ...f, propertyType: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  >
                    {PROPERTY_TYPES.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Star Rating</label>
                  <select
                    value={form.starRating}
                    onChange={e => setForm(f => ({ ...f, starRating: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  >
                    <option value="">Not specified</option>
                    {[1,2,3,4,5].map(n => <option key={n} value={String(n)}>{n} Star</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">City</label>
                  <input
                    value={form.city}
                    onChange={e => setForm(f => ({ ...f, city: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                    placeholder="Dubai"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">State / Region</label>
                  <input
                    value={form.state}
                    onChange={e => setForm(f => ({ ...f, state: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                    placeholder="Dubai"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Country</label>
                  <input
                    value={form.country}
                    onChange={e => setForm(f => ({ ...f, country: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                    placeholder="UAE"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Phone</label>
                  <input
                    value={form.phone}
                    onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                    placeholder="+971 4 xxx xxxx"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Email</label>
                  <input
                    value={form.email}
                    onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                    placeholder="info@property.com"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Website</label>
                  <input
                    value={form.website}
                    onChange={e => setForm(f => ({ ...f, website: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                    placeholder="https://..."
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Manager Name</label>
                  <input
                    value={form.managerName}
                    onChange={e => setForm(f => ({ ...f, managerName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                    placeholder="John Smith"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Manager Title</label>
                  <input
                    value={form.managerTitle}
                    onChange={e => setForm(f => ({ ...f, managerTitle: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                    placeholder="General Manager"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Description</label>
                  <textarea
                    value={form.description}
                    onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                    rows={2}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none"
                    placeholder="Brief description of the property..."
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Custom AI Instructions
                    <span className="ml-1 text-violet-500">(optional)</span>
                  </label>
                  <textarea
                    value={form.aiInstructions}
                    onChange={e => setForm(f => ({ ...f, aiInstructions: e.target.value }))}
                    rows={2}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none"
                    placeholder="e.g. Always mention our rooftop pool. Avoid discussing room prices."
                  />
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {saving ? "Saving…" : editingId ? "Save Changes" : "Create Property"}
                </button>
                <button
                  type="button"
                  onClick={() => { setShowForm(false); setEditingId(null); }}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground hover:text-foreground hover:bg-accent text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Properties List */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin mr-2" />
          Loading properties…
        </div>
      ) : properties.length === 0 ? (
        <div className="text-center py-20">
          <Building2 className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground font-medium">No properties yet</p>
          <p className="text-sm text-muted-foreground/60 mt-1">Add your first property to start managing AI replies per location.</p>
          <button onClick={openNew} className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium transition-colors mx-auto">
            <Plus className="w-4 h-4" /> Add Property
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {properties.map((p) => {
            const isActive = p.id === activeId;
            const isExpanded = expandedId === p.id;
            const location = [p.city, p.country].filter(Boolean).join(", ");
            return (
              <motion.div
                key={p.id}
                layout
                className={`bg-card border rounded-2xl overflow-hidden transition-colors ${
                  isActive ? "border-violet-400 dark:border-violet-600 shadow-md shadow-violet-500/10" : "border-border"
                }`}
              >
                <div className="flex items-center gap-4 p-4">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                    isActive ? "bg-violet-100 dark:bg-violet-900/40 text-violet-600 dark:text-violet-400" : "bg-accent text-muted-foreground"
                  }`}>
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-foreground truncate">{p.name}</span>
                      {isActive && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-900/40 text-violet-600 dark:text-violet-400 uppercase tracking-wider flex-shrink-0">
                          Active
                        </span>
                      )}
                      {p.starRating && (
                        <span className="flex items-center gap-0.5 text-amber-500 text-xs flex-shrink-0">
                          <Star className="w-3 h-3 fill-amber-500" />{p.starRating}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-0.5 text-xs text-muted-foreground">
                      <span className="capitalize">{p.propertyType.replace(/_/g, " ")}</span>
                      {location && (
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3" />{location}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {!isActive && (
                      <button
                        onClick={() => activateMutation.mutate(p.id)}
                        disabled={activateMutation.isPending}
                        className="text-xs px-3 py-1.5 rounded-lg border border-violet-200 dark:border-violet-700 text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-900/20 transition-colors font-medium"
                      >
                        {activateMutation.isPending && activateMutation.variables === p.id
                          ? "Switching…" : "Set Active"}
                      </button>
                    )}
                    <button
                      onClick={() => openEdit(p)}
                      className="p-2 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                      title="Edit"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setDeletingId(p.id)}
                      className="p-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-muted-foreground hover:text-red-500 transition-colors"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : p.id)}
                      className="p-2 rounded-lg hover:bg-accent text-muted-foreground transition-colors"
                    >
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="border-t border-border"
                    >
                      <div className="p-4 grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                        {p.phone && (
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <Phone className="w-3.5 h-3.5 flex-shrink-0" />
                            <span className="truncate">{p.phone}</span>
                          </div>
                        )}
                        {p.email && (
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <Mail className="w-3.5 h-3.5 flex-shrink-0" />
                            <span className="truncate">{p.email}</span>
                          </div>
                        )}
                        {p.website && (
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <Globe className="w-3.5 h-3.5 flex-shrink-0" />
                            <span className="truncate">{p.website}</span>
                          </div>
                        )}
                        {p.managerName && (
                          <div className="col-span-2 md:col-span-3 text-muted-foreground">
                            Manager: <span className="text-foreground font-medium">{p.managerName}{p.managerTitle ? `, ${p.managerTitle}` : ""}</span>
                          </div>
                        )}
                        {p.description && (
                          <div className="col-span-2 md:col-span-3 text-muted-foreground">
                            {p.description}
                          </div>
                        )}
                        {p.aiInstructions && (
                          <div className="col-span-2 md:col-span-3">
                            <span className="text-xs font-medium text-violet-600 dark:text-violet-400">AI Instructions: </span>
                            <span className="text-muted-foreground text-xs">{p.aiInstructions}</span>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Delete confirmation */}
                <AnimatePresence>
                  {deletingId === p.id && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="border-t border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20"
                    >
                      <div className="p-4 flex items-center justify-between gap-4">
                        <p className="text-sm text-red-600 dark:text-red-400">
                          Delete <strong>{p.name}</strong>? This cannot be undone.
                        </p>
                        <div className="flex gap-2 flex-shrink-0">
                          <button
                            onClick={() => setDeletingId(null)}
                            className="px-3 py-1.5 rounded-lg border border-border text-sm text-muted-foreground hover:bg-accent transition-colors"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => deleteMutation.mutate(p.id)}
                            disabled={deleteMutation.isPending}
                            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
                          >
                            {deleteMutation.isPending ? "Deleting…" : "Delete"}
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Active property info banner */}
      {properties.length > 0 && activeId && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground bg-accent/50 rounded-xl px-4 py-3">
          <CheckCircle2 className="w-3.5 h-3.5 text-green-500 flex-shrink-0" />
          AI replies are generated using the context of the active property. Switch the active property to change which profile the AI uses.
        </div>
      )}
    </div>
  );
}
