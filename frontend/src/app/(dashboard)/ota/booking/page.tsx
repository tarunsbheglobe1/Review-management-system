"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Globe2, Star, MessageSquare, TrendingUp, RefreshCw, Settings,
  ThumbsUp, ThumbsDown, Loader2, ListChecks, MonitorPlay, ChevronDown,
} from "lucide-react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar, PieChart, Pie, Cell,
} from "recharts";
import { bookingComApi, propertiesApi } from "@/lib/api";
import { useBookingSync } from "@/lib/useBookingSync";
import { BookingSyncProgress } from "@/components/ui/BookingSyncProgress";

interface Property { id: string; name: string; }

const COLORS = ["#3b82f6", "#8b5cf6", "#10b981", "#f59e0b", "#ef4444", "#06b6d4"];

export default function BookingDashboardPage() {
  const [hotelId, setHotelId] = useState<string>("");
  const [showSyncMenu, setShowSyncMenu] = useState(false);

  const { data: propData } = useQuery({
    queryKey: ["properties"],
    queryFn: () => propertiesApi.getAll().then((r) => r.data.data as { properties: Property[] }),
  });
  const properties = propData?.properties ?? [];

  const { data, isLoading } = useQuery({
    queryKey: ["booking-dashboard", hotelId],
    queryFn: () => bookingComApi.getDashboard(hotelId ? { hotelId } : undefined).then((r) => r.data.data),
    staleTime: 30_000,
  });

  const { syncLatest, syncAll, isTriggering, isSyncing, progress } = useBookingSync(hotelId || undefined, [["booking-dashboard"]]);

  const starData = data
    ? ["5", "4", "3", "2", "1"].map((s) => ({ star: `${s}★`, count: data.starBuckets[s] ?? 0 }))
    : [];

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Globe2 className="w-6 h-6 text-blue-600" /> Booking.com Reviews
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Guest review performance across your Booking.com-connected hotels</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={hotelId}
            onChange={(e) => setHotelId(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="">All hotels</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <Link href="/ota/booking/reviews" className="px-3 py-2 rounded-xl border border-border text-sm font-medium hover:bg-muted transition flex items-center gap-1.5">
            <ListChecks className="w-4 h-4" /> Reviews
          </Link>
          <Link href="/ota/booking/widget" className="px-3 py-2 rounded-xl border border-border text-sm font-medium hover:bg-muted transition flex items-center gap-1.5">
            <MonitorPlay className="w-4 h-4" /> Widget
          </Link>
          <Link href="/ota/booking/settings" className="px-3 py-2 rounded-xl border border-border text-sm font-medium hover:bg-muted transition flex items-center gap-1.5">
            <Settings className="w-4 h-4" /> Settings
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
                <button onClick={() => { setShowSyncMenu(false); syncLatest(); }} className="block w-full text-left px-4 py-2.5 text-sm hover:bg-accent">
                  <span className="font-medium">Sync Latest</span>
                  <p className="text-xs text-muted-foreground">Only reviews newer than the last sync</p>
                </button>
                <button onClick={() => { setShowSyncMenu(false); syncAll(); }} className="block w-full text-left px-4 py-2.5 text-sm hover:bg-accent border-t border-border">
                  <span className="font-medium">Sync All Reviews</span>
                  <p className="text-xs text-muted-foreground">Re-fetch the complete review history</p>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {isSyncing && <BookingSyncProgress progress={progress} />}

      {isLoading || !data ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-24 rounded-2xl bg-muted/30 animate-pulse" />)}
        </div>
      ) : (
        <>
          {/* Stat cards */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard icon={<Star className="w-5 h-5 text-amber-500" />} label="Overall Score" value={`${data.overallScore}/10`} />
            <StatCard icon={<MessageSquare className="w-5 h-5 text-blue-500" />} label="Total Reviews" value={data.totalReviews} />
            <StatCard icon={<ThumbsUp className="w-5 h-5 text-emerald-500" />} label="Positive Reviews" value={`${data.positiveReviews} (${data.positiveReviewPercentage}%)`} />
            <StatCard icon={<ThumbsDown className="w-5 h-5 text-red-500" />} label="Negative Reviews" value={`${data.negativeReviews} (${data.negativeReviewPercentage}%)`} />
            <StatCard icon={<MessageSquare className="w-5 h-5 text-violet-500" />} label="Unanswered" value={data.unansweredReviews} />
            <StatCard icon={<MessageSquare className="w-5 h-5 text-emerald-500" />} label="Replied" value={`${data.repliedReviews} (${data.replyRatePercent}%)`} />
            <StatCard icon={<TrendingUp className="w-5 h-5 text-blue-500" />} label="Today / Week / Month" value={`${data.todayReviews} / ${data.weekReviews} / ${data.monthReviews}`} />
            <StatCard icon={<Star className="w-5 h-5 text-amber-500" />} label="Avg Rating" value={`${data.averageRating}/10`} />
          </div>

          {/* Booking.com property score breakdown (from GET /review-api/properties/{Hotel_ID}/score) */}
          {data.categoryScores && (
            <ChartCard title="Property Score Breakdown">
              <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
                {Object.entries(data.categoryScores).map(([key, value]) => (
                  <div key={key} className="text-center p-2 rounded-xl bg-muted/40">
                    <p className="text-[10px] text-muted-foreground uppercase">{key}</p>
                    <p className="text-sm font-semibold text-foreground">{value == null ? "-" : String(value)}</p>
                  </div>
                ))}
              </div>
            </ChartCard>
          )}

          {/* Star buckets + score trend */}
          <div className="grid lg:grid-cols-2 gap-4">
            <ChartCard title="Reviews by Star Bucket">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={starData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="star" fontSize={12} />
                  <YAxis fontSize={12} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                    {starData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Average Score Trend (30 days)">
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={data.averageScoreTrend}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="date" fontSize={10} />
                  <YAxis domain={[0, 10]} fontSize={12} />
                  <Tooltip />
                  <Line type="monotone" dataKey="averageScore" stroke="#3b82f6" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          {/* Country / language distribution */}
          <div className="grid lg:grid-cols-2 gap-4">
            <ChartCard title="Guest Country Distribution">
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={data.countryDistribution.slice(0, 8)} dataKey="count" nameKey="label" outerRadius={80} label>
                    {data.countryDistribution.slice(0, 8).map((_: unknown, i: number) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Guest Language Distribution">
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={data.languageDistribution.slice(0, 8)} dataKey="count" nameKey="label" outerRadius={80} label>
                    {data.languageDistribution.slice(0, 8).map((_: unknown, i: number) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          {/* Complaints / compliments */}
          <div className="grid lg:grid-cols-2 gap-4">
            <ChartCard title="Top Complaints">
              <KeywordList items={data.topComplaints} tone="red" />
            </ChartCard>
            <ChartCard title="Top Positive Keywords">
              <KeywordList items={data.topPositiveKeywords} tone="emerald" />
            </ChartCard>
          </div>

          {/* Recent reviews */}
          <ChartCard title="Recent Reviews">
            <div className="divide-y divide-border">
              {data.recentReviews.length === 0 && <p className="text-sm text-muted-foreground py-4">No reviews yet.</p>}
              {data.recentReviews.map((r: any) => (
                <Link key={r.id} href={`/ota/booking/reviews/${r.id}`} className="flex items-center justify-between py-3 hover:bg-muted/40 -mx-2 px-2 rounded-lg transition">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{r.guestName}</p>
                    <p className="text-xs text-muted-foreground truncate">{r.headline || r.positiveReview || r.negativeReview || "No comment"}</p>
                  </div>
                  <span className="text-sm font-semibold text-amber-600 flex-shrink-0 ml-3">{r.overallScore}/10</span>
                </Link>
              ))}
            </div>
          </ChartCard>
        </>
      )}
    </div>
  );
}

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-2 mb-2">{icon}<span className="text-xs font-medium text-muted-foreground">{label}</span></div>
      <p className="text-xl font-bold text-foreground">{value}</p>
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-sm font-semibold text-foreground mb-3">{title}</p>
      {children}
    </div>
  );
}

function KeywordList({ items, tone }: { items: { keyword: string; count: number }[]; tone: "red" | "emerald" }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Not enough data yet.</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((k) => (
        <span
          key={k.keyword}
          className={`px-2.5 py-1 rounded-full text-xs font-medium ${tone === "red" ? "bg-red-50 text-red-600 dark:bg-red-900/20" : "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/20"}`}
        >
          {k.keyword} · {k.count}
        </span>
      ))}
    </div>
  );
}
