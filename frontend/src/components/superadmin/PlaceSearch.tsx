"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Loader2, Search } from "lucide-react";
import { superAdminApi } from "@/lib/api";
import { toast } from "sonner";

interface Prediction { placeId: string; mainText: string; secondaryText: string; }

export function PlaceSearch({ onSelect, placeholder, autoFocus }: { onSelect: (d: any) => void; placeholder?: string; autoFocus?: boolean }) {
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
    } catch {
      toast.error("Could not fetch place details");
    } finally {
      setFilling(false);
    }
  };

  return (
    <div ref={ref} className="relative">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500 pointer-events-none" />
        <input
          autoFocus={autoFocus}
          value={q}
          onChange={e => { setQ(e.target.value); search(e.target.value); }}
          onFocus={() => results.length > 0 && setOpen(true)}
          className="w-full pl-10 pr-10 py-2.5 bg-slate-100 dark:bg-slate-700 border border-violet-500/50 rounded-xl text-slate-900 dark:text-white text-sm placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500/40 transition"
          placeholder={placeholder || "Type hotel or restaurant name to search Google…"}
        />
        {(loading || filling) && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-violet-400" />
        )}
      </div>
      {open && results.length > 0 && (
        <div className="absolute z-50 top-full mt-1 w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xl shadow-2xl overflow-hidden">
          {results.map(p => (
            <button
              key={p.placeId}
              type="button"
              onClick={() => pick(p)}
              className="w-full text-left px-4 py-3 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors border-b border-slate-100 dark:border-slate-700 last:border-0"
            >
              <p className="text-sm font-medium text-slate-900 dark:text-white">{p.mainText}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{p.secondaryText}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
