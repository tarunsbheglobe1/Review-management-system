"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Search, Filter, RefreshCw, Download, Star, ChevronLeft, ChevronRight,
  Loader2, Eye, MessageSquare, ChevronDown, History,
} from "lucide-react";
import { bookingComApi, propertiesApi } from "@/lib/api";
import { useDebounce } from "@/lib/useDebounce";
import { useBookingSync } from "@/lib/useBookingSync";
import { BookingSyncProgress } from "@/components/ui/BookingSyncProgress";

interface Property { id: string; name: string; }

export default function BookingReviewsPage() {
  const [search, setSearch] = useState("");
  const [hotelId, setHotelId] = useState("");
  const [score, setScore] = useState("all");
  const [country, setCountry] = useState("all");
  const [language, setLanguage] = useState("all");
  const [replyStatus, setReplyStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const [showSyncMenu, setShowSyncMenu] = useState(false);

  const debouncedSearch = useDebounce(search, 350);

  const { data: propData } = useQuery({
    queryKey: ["properties"],
    queryFn: () => propertiesApi.getAll().then((r) => r.data.data as { properties: Property[] }),
  });
  const properties = propData?.properties ?? [];

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["booking-reviews", debouncedSearch, hotelId, score, country, language, replyStatus, page],
    queryFn: () =>
      bookingComApi
        .getReviews({
          page, limit: 20,
          search: debouncedSearch || undefined,
          hotelId: hotelId || undefined,
          score: score !== "all" ? score : undefined,
          country: country !== "all" ? country : undefined,
          language: language !== "all" ? language : undefined,
          replyStatus: replyStatus !== "all" ? replyStatus : undefined,
        })
        .then((r) => r.data.data),
    placeholderData: (prev) => prev,
    staleTime: 15_000,
  });

  const reviews: any[] = data?.reviews ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const filterValues = data?.filterValues ?? { countries: [], languages: [] };

  const { syncLatest, syncAll, isTriggering, isSyncing, progress } = useBookingSync(hotelId || undefined, [["booking-reviews"]]);

  const handleExport = async (format: "csv" | "xlsx" | "pdf") => {
    try {
      const res = await bookingComApi.export(format, { hotelId: hotelId || undefined, search: debouncedSearch || undefined });
      const url = URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement("a");
      a.href = url; a.download = `booking-reviews-${Date.now()}.${format}`; a.click();
      URL.revokeObjectURL(url);
      toast.success("Export ready");
    } catch {
      toast.error("Export failed");
    }
  };

  const scoreColor = (s: number) => (s >= 8 ? "text-emerald-600" : s >= 5 ? "text-amber-500" : "text-red-500");

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Star className="w-6 h-6 text-amber-500" /> Booking.com Reviews
          </h1>
          <p className="text-sm text-muted-foreground mt-1">{total} review{total !== 1 ? "s" : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => refetch()} className="p-2 rounded-xl border border-border hover:bg-muted transition"><RefreshCw className={`w-4 h-4 ${isFetching ? "animate-spin" : ""}`} /></button>
          <div className="relative group">
            <button className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border text-sm font-medium hover:bg-muted transition">
              <Download className="w-4 h-4" /> Export
            </button>
            <div className="absolute right-0 mt-1 hidden group-hover:block bg-popover border border-border rounded-xl shadow-lg z-10 overflow-hidden">
              {(["csv", "xlsx", "pdf"] as const).map((f) => (
                <button key={f} onClick={() => handleExport(f)} className="block w-full text-left px-4 py-2 text-sm hover:bg-accent uppercase">{f}</button>
              ))}
            </div>
          </div>
          <Link href="/ota/booking/settings" className="p-2 rounded-xl border border-border hover:bg-muted transition" title="Sync history & settings">
            <History className="w-4 h-4" />
          </Link>
          <div className="relative">
            <div className="inline-flex rounded-xl overflow-hidden shadow-md">
              <button
                onClick={syncLatest}
                disabled={isTriggering || isSyncing}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-blue-600 to-violet-600 text-white text-sm font-medium hover:opacity-90 disabled:opacity-60 transition"
              >
                {isTriggering || isSyncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                {isSyncing ? "Syncing…" : "Sync Latest"}
              </button>
              <button
                onClick={() => setShowSyncMenu((v) => !v)}
                disabled={isTriggering || isSyncing}
                className="px-2 bg-gradient-to-r from-blue-600 to-violet-600 text-white border-l border-white/20 hover:opacity-90 disabled:opacity-60 transition"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
            {showSyncMenu && (
              <div className="absolute right-0 mt-1 w-64 bg-popover border border-border rounded-xl shadow-lg z-10 overflow-hidden">
                <button
                  onClick={() => { setShowSyncMenu(false); syncLatest(); }}
                  className="block w-full text-left px-4 py-2.5 text-sm hover:bg-accent"
                >
                  <span className="font-medium">Sync Latest</span>
                  <p className="text-xs text-muted-foreground">Only reviews newer than the last sync</p>
                </button>
                <button
                  onClick={() => { setShowSyncMenu(false); syncAll(); }}
                  className="block w-full text-left px-4 py-2.5 text-sm hover:bg-accent border-t border-border"
                >
                  <span className="font-medium">Sync All Reviews</span>
                  <p className="text-xs text-muted-foreground">Re-fetch the complete review history</p>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {isSyncing && <BookingSyncProgress progress={progress} />}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search guest name, headline, or comment…"
            className="w-full pl-9 pr-4 py-2.5 text-sm rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
        <button
          onClick={() => setShowFilters((f) => !f)}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition ${showFilters ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-600" : "border-border hover:bg-muted"}`}
        >
          <Filter className="w-4 h-4" /> Filters
        </button>
      </div>

      {showFilters && (
        <div className="grid sm:grid-cols-3 lg:grid-cols-5 gap-3 p-4 rounded-2xl bg-muted/30 border border-border">
          <Select label="Hotel" value={hotelId} onChange={setHotelId} options={[{ value: "", label: "All hotels" }, ...properties.map((p) => ({ value: p.id, label: p.name }))]} />
          <Select label="Score" value={score} onChange={setScore} options={[{ value: "all", label: "All scores" }, ...[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((s) => ({ value: String(s), label: `${s}+` }))]} />
          <Select label="Country" value={country} onChange={setCountry} options={[{ value: "all", label: "All countries" }, ...filterValues.countries.map((c: string) => ({ value: c, label: c }))]} />
          <Select label="Language" value={language} onChange={setLanguage} options={[{ value: "all", label: "All languages" }, ...filterValues.languages.map((l: string) => ({ value: l, label: l }))]} />
          <Select label="Reply Status" value={replyStatus} onChange={setReplyStatus} options={[{ value: "all", label: "All" }, { value: "unreplied", label: "Not replied" }, { value: "replied", label: "Replied" }]} />
        </div>
      )}

      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground uppercase">
              <tr>
                <th className="text-left px-4 py-3">Date</th>
                <th className="text-left px-4 py-3">Guest</th>
                <th className="text-left px-4 py-3">Reservation ID</th>
                <th className="text-left px-4 py-3">Country</th>
                <th className="text-left px-4 py-3">Language</th>
                <th className="text-left px-4 py-3">Score</th>
                <th className="text-left px-4 py-3">Headline</th>
                <th className="text-left px-4 py-3">Positive</th>
                <th className="text-left px-4 py-3">Negative</th>
                <th className="text-left px-4 py-3">Reply</th>
                <th className="text-left px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr><td colSpan={11} className="px-4 py-10 text-center text-muted-foreground">Loading…</td></tr>
              ) : reviews.length === 0 ? (
                <tr><td colSpan={11} className="px-4 py-10 text-center text-muted-foreground">No reviews found</td></tr>
              ) : (
                reviews.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/30 transition">
                    <td className="px-4 py-3 whitespace-nowrap">{new Date(r.createdTimestamp).toLocaleDateString()}</td>
                    <td className="px-4 py-3 font-medium text-foreground">{r.guestName}{r.isGenius && <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-600">Genius</span>}</td>
                    <td className="px-4 py-3">{r.reservationId || "-"}</td>
                    <td className="px-4 py-3">{r.countryCode || "-"}</td>
                    <td className="px-4 py-3">{r.languageCode || "-"}</td>
                    <td className={`px-4 py-3 font-semibold ${scoreColor(r.overallScore)}`}>{r.overallScore}/10</td>
                    <td className="px-4 py-3 max-w-[160px] truncate">{r.headline || "-"}</td>
                    <td className="px-4 py-3 max-w-[160px] truncate">{r.positiveReview || "-"}</td>
                    <td className="px-4 py-3 max-w-[160px] truncate">{r.negativeReview || "-"}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.isReplied ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"}`}>
                        {r.isReplied ? "Replied" : "Not replied"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/ota/booking/reviews/${r.id}`} className="inline-flex items-center gap-1 text-blue-600 hover:underline text-xs font-medium">
                        {!r.isReplied ? <><MessageSquare className="w-3.5 h-3.5" /> Reply</> : <><Eye className="w-3.5 h-3.5" /> View</>}
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Page {page} of {totalPages}</p>
          <div className="flex gap-1">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="p-2 rounded-lg border border-border hover:bg-muted disabled:opacity-40"><ChevronLeft className="w-4 h-4" /></button>
            <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="p-2 rounded-lg border border-border hover:bg-muted disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
      )}
    </div>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div>
      <label className="text-xs font-medium text-muted-foreground block mb-1.5">{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full px-3 py-2 text-sm rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/20">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}
