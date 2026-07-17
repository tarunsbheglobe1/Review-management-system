"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar, Cell, Legend,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ComposedChart, Line, LineChart,
} from "recharts";
import {
  TrendingUp, TrendingDown, Star, MessageSquare, Sparkles,
  Activity, BarChart2, WifiOff, Settings, AlertTriangle,
  Clock, CheckCircle2, ThumbsUp, ThumbsDown, Bot, Globe2,
} from "lucide-react";
import { StatsCard } from "@/components/ui/StatsCard";
import { analyticsApi } from "@/lib/api";
import Link from "next/link";

// Same RangeKey vocabulary as the Dashboard / Super Admin Dashboard / Reports
// pages (backend/src/utils/dateRange.ts) — this used to be a separate
// "7d/30d/90d/1y" selector that only actually reached the trends chart,
// while summary/rating-distribution silently kept reading the backend's
// default (last 7 days) no matter what was selected. One vocabulary, passed
// to every query below, so every widget on this page reflects the same range.
const RANGES = [
  { key: "7d",        label: "7D" },
  { key: "15d",       label: "15D" },
  { key: "thisMonth", label: "This Month" },
  { key: "lastMonth", label: "Last Month" },
  { key: "thisYear",  label: "This Year" },
  { key: "lastYear",  label: "Last Year" },
  { key: "all",       label: "All Time" },
] as const;
type RangeKeyLocal = typeof RANGES[number]["key"];

// ─── Types ──────────────────────────────────────────────────────────────────

interface ChannelSummary {
  totalReviews: number;
  averageRating: number;
  positiveCount: number;
  negativeCount: number;
  neutralCount: number;
  repliedCount: number;
  unrepliedCount: number;
  replyRate: number;
  avgReplyTimeHours: number | null;
}

interface Summary {
  totalReviews: number;
  totalReviewsAllTime: number;
  averageRating: number;
  replyRate: number;
  reviewGrowth: number;
  positiveCount: number;
  negativeCount: number;
  neutralCount: number;
  repliedCount: number;
  unrepliedCount: number;
  avgReplyTimeHours: number | null;
  channels?: { google: ChannelSummary; booking: ChannelSummary; expedia: ChannelSummary; agoda: ChannelSummary; tripadvisor: ChannelSummary };
}

interface TrendPoint {
  date: string;
  reviews: number;
  avgRating: number;
  positive: number;
  negative: number;
  neutral: number;
  googleReviews: number;
  bookingReviews: number;
  expediaReviews: number;
  agodaReviews: number;
  tripadvisorReviews: number;
}

interface RatingDist {
  rating: string;
  count: number;
  google: number;
  booking: number;
  expedia: number;
  agoda: number;
  tripadvisor: number;
}

interface Keyword {
  word: string;
  count: number;
  sentiment: "positive" | "negative" | "neutral";
  channels: ("google" | "booking" | "expedia" | "agoda" | "tripadvisor")[];
}

interface MonthlyComp {
  month: string;
  thisYear: number;
  lastYear: number;
  thisYearGoogle: number;
  thisYearBooking: number;
  thisYearExpedia: number;
  thisYearAgoda: number;
  thisYearTripadvisor: number;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const RATING_COLORS = ["#22c55e", "#84cc16", "#eab308", "#f97316", "#ef4444"];

// ─── Sub-components ──────────────────────────────────────────────────────────

const CustomTooltip = ({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string; payload?: Partial<TrendPoint> }>;
  label?: string;
}) => {
  if (active && payload && payload.length) {
    const point = payload[0]?.payload;
    const hasChannelSplit = point && (point.googleReviews != null || point.bookingReviews != null || point.expediaReviews != null || point.agodaReviews != null || point.tripadvisorReviews != null);
    return (
      <div className="bg-popover border border-border rounded-lg p-3 shadow-lg text-xs">
        <p className="font-semibold text-foreground mb-2">{label}</p>
        {payload.map((entry, i) => (
          <div key={i} className="flex items-center gap-2 mb-0.5">
            <div className="w-2 h-2 rounded-full" style={{ background: entry.color }} />
            <span className="text-muted-foreground capitalize">{entry.name}:</span>
            <span className="font-medium">{entry.value}</span>
          </div>
        ))}
        {hasChannelSplit && (
          <div className="mt-1.5 pt-1.5 border-t border-border text-muted-foreground">
            <span>Google: {point.googleReviews ?? 0}</span>
            <span className="mx-1.5">·</span>
            <span>Booking.com: {point.bookingReviews ?? 0}</span>
            <span className="mx-1.5">·</span>
            <span>Expedia: {point.expediaReviews ?? 0}</span>
            <span className="mx-1.5">·</span>
            <span>Agoda: {point.agodaReviews ?? 0}</span>
            <span className="mx-1.5">·</span>
            <span>TripAdvisor: {point.tripadvisorReviews ?? 0}</span>
          </div>
        )}
      </div>
    );
  }
  return null;
};

function ChartSkeleton({ height = 240 }: { height?: number }) {
  return (
    <div
      className="animate-pulse bg-muted/40 rounded-lg w-full"
      style={{ height }}
    />
  );
}

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground" style={{ height: 200 }}>
      <BarChart2 className="w-8 h-8 opacity-30" />
      <p className="text-xs">{label}</p>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AnalyticsPage() {
  const [range, setRange] = useState<RangeKeyLocal>("7d");

  // queryKey includes `range` so every one of these refetches when the
  // selector changes — previously only `getTrends` received the period at
  // all, so switching the selector silently left the stat cards, rating
  // distribution, and by-channel breakdown showing the backend's default
  // (last 7 days) no matter what was picked.
  const { data: summaryRaw, isLoading: summaryLoading } = useQuery({
    queryKey: ["analytics-summary", range],
    queryFn: () => analyticsApi.getSummary({ range }).then((r) => r.data.data as Summary),
    retry: 1,
  });

  // The trend chart is deliberately a fixed 12-month view (it's a trend line,
  // not a snapshot) — it does not follow the range selector above; labeled
  // explicitly below so that's clear rather than implied.
  const { data: trendsRaw, isLoading: trendsLoading } = useQuery({
    queryKey: ["analytics-trends", "1y"],
    queryFn: () => analyticsApi.getTrends("1y").then((r) => r.data.data as TrendPoint[]),
    enabled: (summaryRaw?.totalReviewsAllTime ?? 0) > 0,
    retry: 1,
  });

  const { data: ratingDistRaw, isLoading: ratingLoading } = useQuery({
    queryKey: ["analytics-rating-distribution", range],
    queryFn: () => analyticsApi.getRatingDistribution({ range }).then((r) => r.data.data as RatingDist[]),
    enabled: (summaryRaw?.totalReviewsAllTime ?? 0) > 0,
    retry: 1,
  });

  const { data: keywordsRaw, isLoading: keywordsLoading } = useQuery({
    queryKey: ["analytics-keywords"],
    queryFn: () => analyticsApi.getKeywords().then((r) => r.data.data as Keyword[]),
    enabled: (summaryRaw?.totalReviewsAllTime ?? 0) > 0,
    retry: 1,
  });

  const { data: monthlyRaw, isLoading: monthlyLoading } = useQuery({
    queryKey: ["analytics-monthly-comparison"],
    queryFn: () => analyticsApi.getMonthlyComparison().then((r) => r.data.data as MonthlyComp[]),
    enabled: (summaryRaw?.totalReviewsAllTime ?? 0) > 0,
    retry: 1,
  });

  const summary = summaryRaw ?? null;
  // Lifetime total, not the range-scoped one — a tenant with real history
  // but nothing in, say, the last 7 days should still see their normal
  // dashboard, not the "no reviews yet, connect a channel" empty state.
  const hasData = (summary?.totalReviewsAllTime ?? 0) > 0;
  // Pending/replied come straight from the same range-scoped, all-5-channel
  // summary as everything else on this page — this used to be a separate,
  // Google-only, un-range-scoped `/reviews` query subtracted from the
  // (5-channel, range-scoped) total, which could produce a nonsensical or
  // even negative "Replied Reviews" count for any tenant using OTA channels.
  const pendingReplies: number = summary?.unrepliedCount ?? 0;
  const trends = trendsRaw ?? [];
  const ratingDist = (ratingDistRaw ?? []).map((r, i) => ({ ...r, fill: RATING_COLORS[i] ?? "#94a3b8" }));
  const keywords = keywordsRaw ?? [];
  const monthlyComp = monthlyRaw ?? [];

  // Build radar data from summary when available
  const radarData = summary
    ? [
        { subject: "Response Rate", value: Math.min(100, Math.round(summary.replyRate)), fullMark: 100 },
        { subject: "Avg Rating", value: Math.round((summary.averageRating / 5) * 100), fullMark: 100 },
        {
          subject: "Sentiment",
          value: summary.totalReviews > 0
            ? Math.round((summary.positiveCount / summary.totalReviews) * 100)
            : 0,
          fullMark: 100,
        },
        { subject: "Growth", value: Math.min(100, Math.max(0, Math.round(50 + summary.reviewGrowth))), fullMark: 100 },
        {
          subject: "Engagement",
          value: Math.min(100, Math.round(summary.replyRate * 0.9)),
          fullMark: 100,
        },
        {
          subject: "Visibility",
          value: Math.min(100, Math.round((summary.totalReviews / 10) + 50)),
          fullMark: 100,
        },
      ]
    : [];

  // ── Stat cards ──────────────────────────────────────────────────────────────
  const stats = [
    {
      title: "Total Reviews",
      value: summaryLoading ? "—" : String(summary?.totalReviews ?? 0),
      change: summary?.reviewGrowth ?? 0,
      icon: Star,
      iconColor: "text-amber-500",
      iconBg: "bg-amber-50 dark:bg-amber-900/20",
    },
    {
      title: "Avg Rating",
      value: summaryLoading ? "—" : (summary?.averageRating ?? 0).toFixed(1),
      change: 0,
      icon: TrendingUp,
      iconColor: "text-green-500",
      iconBg: "bg-green-50 dark:bg-green-900/20",
    },
    {
      title: "Reply Rate",
      value: summaryLoading ? "—" : `${Math.round(summary?.replyRate ?? 0)}%`,
      change: 0,
      icon: MessageSquare,
      iconColor: "text-blue-500",
      iconBg: "bg-blue-50 dark:bg-blue-900/20",
    },
    {
      title: "Review Growth",
      value: summaryLoading ? "—" : `${(summary?.reviewGrowth ?? 0) >= 0 ? "+" : ""}${Math.round(summary?.reviewGrowth ?? 0)}%`,
      change: summary?.reviewGrowth ?? 0,
      icon: Activity,
      iconColor: "text-violet-500",
      iconBg: "bg-violet-50 dark:bg-violet-900/20",
    },
  ];

  const deepStats = [
    {
      label: "Positive Reviews",
      value: summaryLoading ? "—" : String(summary?.positiveCount ?? 0),
      sub: summary ? `${Math.round((summary.positiveCount / Math.max(summary.totalReviews, 1)) * 100)}% of total` : "",
      icon: ThumbsUp, color: "text-emerald-500", bg: "bg-emerald-50 dark:bg-emerald-900/20",
    },
    {
      label: "Negative Reviews",
      value: summaryLoading ? "—" : String(summary?.negativeCount ?? 0),
      sub: summary ? `${Math.round((summary.negativeCount / Math.max(summary.totalReviews, 1)) * 100)}% of total` : "",
      icon: ThumbsDown, color: "text-red-500", bg: "bg-red-50 dark:bg-red-900/20",
    },
    {
      label: "Pending Replies",
      value: summaryLoading ? "—" : String(pendingReplies),
      sub: pendingReplies > 0 ? "Needs attention" : "All replied",
      icon: Clock,
      color: pendingReplies > 10 ? "text-red-500" : pendingReplies > 0 ? "text-amber-500" : "text-green-500",
      bg: pendingReplies > 10 ? "bg-red-50 dark:bg-red-900/20" : pendingReplies > 0 ? "bg-amber-50 dark:bg-amber-900/20" : "bg-green-50 dark:bg-green-900/20",
    },
    {
      label: "Replied Reviews",
      value: summaryLoading ? "—" : String(summary?.repliedCount ?? 0),
      sub: summary ? `${Math.round(summary.replyRate)}% reply rate` : "",
      icon: CheckCircle2, color: "text-blue-500", bg: "bg-blue-50 dark:bg-blue-900/20",
    },
    {
      label: "Avg Reply Time",
      value: summaryLoading ? "—" : summary?.avgReplyTimeHours != null
        ? (summary.avgReplyTimeHours < 24 ? `${summary.avgReplyTimeHours}h` : `${Math.round(summary.avgReplyTimeHours / 24 * 10) / 10}d`)
        : "—",
      sub: summary?.avgReplyTimeHours != null ? "From review to reply" : "No replies yet",
      icon: Clock, color: "text-cyan-500", bg: "bg-cyan-50 dark:bg-cyan-900/20",
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Analytics</h2>
          <p className="text-sm text-muted-foreground">Deep insights into your review performance</p>
        </div>
        <div className="flex flex-wrap bg-muted rounded-lg p-0.5 border border-border">
          {RANGES.map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap ${
                range === r.key
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Primary stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s, i) => (
          <StatsCard key={s.title} {...s} index={i} />
        ))}
      </div>

      {/* Deep stats row */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {deepStats.map(({ label, value, sub, icon: Icon, color, bg }) => (
          <div key={label} className="bg-card border border-border rounded-xl p-4">
            <div className={`w-7 h-7 rounded-lg flex items-center justify-center mb-2.5 ${bg}`}>
              <Icon className={`w-3.5 h-3.5 ${color}`} />
            </div>
            <p className="text-lg font-bold text-foreground">{value}</p>
            <p className="text-xs font-medium text-foreground/80 leading-tight">{label}</p>
            {sub && <p className="text-[10px] text-muted-foreground mt-0.5">{sub}</p>}
          </div>
        ))}
      </div>

      {/* By Channel — every connected review source, broken out so the combined
          numbers above never read as a black box */}
      {!summaryLoading && summary?.channels && (
        summary.channels.google.totalReviews + summary.channels.booking.totalReviews + summary.channels.expedia.totalReviews
        + summary.channels.agoda.totalReviews + summary.channels.tripadvisor.totalReviews > 0
      ) && (
        <div className="bg-card border border-border rounded-xl p-5">
          <h3 className="text-sm font-semibold mb-3">By Channel</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {([
              { key: "google" as const, label: "Google", icon: Star, color: "text-amber-500", bg: "bg-amber-50 dark:bg-amber-900/20" },
              { key: "booking" as const, label: "Booking.com", icon: Globe2, color: "text-blue-500", bg: "bg-blue-50 dark:bg-blue-900/20" },
              { key: "expedia" as const, label: "Expedia", icon: Globe2, color: "text-violet-500", bg: "bg-violet-50 dark:bg-violet-900/20" },
              { key: "agoda" as const, label: "Agoda", icon: Globe2, color: "text-rose-500", bg: "bg-rose-50 dark:bg-rose-900/20" },
              { key: "tripadvisor" as const, label: "TripAdvisor", icon: Globe2, color: "text-green-500", bg: "bg-green-50 dark:bg-green-900/20" },
            ]).map(({ key, label, icon: Icon, color, bg }) => {
              const c = summary.channels![key];
              return (
                <div key={key} className="flex items-center gap-3 p-3 rounded-lg border border-border">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${bg}`}>
                    <Icon className={`w-4 h-4 ${color}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground">{label}</p>
                    {c.totalReviews > 0 ? (
                      <p className="text-xs text-muted-foreground">
                        {c.totalReviews} review{c.totalReviews === 1 ? "" : "s"} · {c.averageRating.toFixed(1)}★ avg · {Math.round(c.replyRate)}% replied
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground">No reviews yet</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Urgency banner */}
      {!summaryLoading && pendingReplies > 5 && (
        <div className="flex items-center gap-3 p-4 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/10">
          <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0" />
          <div className="flex-1">
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              {pendingReplies} reviews need a reply
            </p>
            <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
              Replying quickly improves your ranking and shows guests you care. Use the Automation page to batch-approve AI drafts.
            </p>
          </div>
          <Link
            href="/automation"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white text-xs font-medium rounded-lg transition flex-shrink-0"
          >
            <Bot className="w-3.5 h-3.5" /> Open Queue
          </Link>
        </div>
      )}

      {/* No-data empty state */}
      {!summaryLoading && !hasData && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border-2 border-dashed border-border bg-card p-12 text-center"
        >
          <div className="mx-auto w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mb-4">
            <WifiOff className="w-7 h-7 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-semibold text-foreground mb-2">No data yet</h3>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-6">
            Analytics will populate once a review channel — Google Business Profile, Booking.com, Expedia, Agoda, or TripAdvisor — is connected and synced. Expedia, Agoda, and TripAdvisor are set up by your Super Admin.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              href="/settings"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition"
            >
              <Settings className="w-4 h-4" />
              Configure Settings
            </Link>
            <Link
              href="/integrations"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted transition"
            >
              Connect Google
            </Link>
            <Link
              href="/ota/booking/settings"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted transition"
            >
              Connect Booking.com
            </Link>
            <Link
              href="/ota/expedia"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted transition"
            >
              View Expedia
            </Link>
            <Link
              href="/ota/agoda"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted transition"
            >
              View Agoda
            </Link>
            <Link
              href="/ota/tripadvisor"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted transition"
            >
              View TripAdvisor
            </Link>
          </div>
        </motion.div>
      )}

      {/* Charts — only rendered when data exists */}
      {(hasData || summaryLoading) && (
        <>
          {/* Row 1: Volume Trend + Rating Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 }}
              className="lg:col-span-2 bg-card border border-border rounded-xl p-5"
            >
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold">Review Volume & Avg Rating Trend</h3>
                  <p className="text-xs text-muted-foreground">Monthly reviews (bars) + average rating (line)</p>
                </div>
                <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                  <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-indigo-500/30 inline-block" /> Volume</span>
                  <span className="flex items-center gap-1"><span className="w-3 h-1 bg-amber-400 inline-block rounded" /> Avg Rating</span>
                </div>
              </div>
              {trendsLoading ? (
                <ChartSkeleton height={240} />
              ) : trends.length === 0 ? (
                <EmptyChart label="No trend data for this period" />
              ) : (
                <ResponsiveContainer width="100%" height={240}>
                  <ComposedChart data={trends}>
                    <defs>
                      <linearGradient id="reviewsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="left" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="right" orientation="right" domain={[1, 5]} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} tickCount={5} />
                    <Tooltip content={<CustomTooltip />} />
                    <Area yAxisId="left" type="monotone" dataKey="reviews" stroke="#6366f1" strokeWidth={2} fill="url(#reviewsGrad)" name="Reviews" />
                    <Line yAxisId="right" type="monotone" dataKey="avgRating" stroke="#f59e0b" strokeWidth={2.5} dot={false} name="Avg Rating" />
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="bg-card border border-border rounded-xl p-5"
            >
              <h3 className="text-sm font-semibold mb-1">Rating Distribution</h3>
              <p className="text-xs text-muted-foreground mb-4">Reviews by star count</p>
              {ratingLoading ? (
                <ChartSkeleton height={200} />
              ) : ratingDist.length === 0 ? (
                <EmptyChart label="No rating data" />
              ) : (
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={ratingDist} layout="vertical">
                    <XAxis
                      type="number"
                      tick={{ fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      dataKey="rating"
                      type="category"
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                      width={28}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "hsl(var(--popover))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                      formatter={(value: number, _name: string, item: { payload?: RatingDist }) => {
                        const p = item?.payload;
                        return [p ? `${value} (Google: ${p.google} · Booking.com: ${p.booking} · Expedia: ${p.expedia} · Agoda: ${p.agoda} · TripAdvisor: ${p.tripadvisor})` : value, "Reviews"];
                      }}
                    />
                    <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                      {ratingDist.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </motion.div>
          </div>

          {/* Row 2: Sentiment Trend + Radar */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25 }}
              className="lg:col-span-2 bg-card border border-border rounded-xl p-5"
            >
              <h3 className="text-sm font-semibold mb-1">Sentiment Trends</h3>
              <p className="text-xs text-muted-foreground mb-4">Monthly positive vs negative breakdown</p>
              {trendsLoading ? (
                <ChartSkeleton height={220} />
              ) : trends.length === 0 ? (
                <EmptyChart label="No sentiment data for this period" />
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={trends} stackOffset="sign">
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<CustomTooltip />} />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: "11px" }} />
                    <Bar dataKey="positive" fill="#22c55e" name="Positive" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="neutral" fill="#94a3b8" name="Neutral" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="negative" fill="#ef4444" name="Negative" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="bg-card border border-border rounded-xl p-5"
            >
              <h3 className="text-sm font-semibold mb-1">Reputation Score</h3>
              <p className="text-xs text-muted-foreground mb-2">Performance across key metrics</p>
              {summaryLoading ? (
                <ChartSkeleton height={240} />
              ) : radarData.length === 0 ? (
                <EmptyChart label="No reputation data" />
              ) : (
                <ResponsiveContainer width="100%" height={240}>
                  <RadarChart data={radarData}>
                    <PolarGrid stroke="hsl(var(--border))" />
                    <PolarAngleAxis
                      dataKey="subject"
                      tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                    />
                    <PolarRadiusAxis angle={90} domain={[0, 100]} tick={false} axisLine={false} />
                    <Radar
                      name="Score"
                      dataKey="value"
                      stroke="#6366f1"
                      fill="#6366f1"
                      fillOpacity={0.2}
                      strokeWidth={2}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              )}
            </motion.div>
          </div>

          {/* Row 3: YoY + Keywords */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 }}
              className="bg-card border border-border rounded-xl p-5"
            >
              <h3 className="text-sm font-semibold mb-1">Year-over-Year Comparison</h3>
              <p className="text-xs text-muted-foreground mb-4">This year vs last year (monthly)</p>
              {monthlyLoading ? (
                <ChartSkeleton height={220} />
              ) : monthlyComp.length === 0 ? (
                <EmptyChart label="Not enough data for year-over-year comparison" />
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={monthlyComp}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "hsl(var(--popover))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                      formatter={(value: number, name: string, item: { payload?: MonthlyComp }) => {
                        const p = item?.payload;
                        if (name === "This Year" && p) return [`${value} (Google: ${p.thisYearGoogle} · Booking.com: ${p.thisYearBooking} · Expedia: ${p.thisYearExpedia} · Agoda: ${p.thisYearAgoda} · TripAdvisor: ${p.thisYearTripadvisor})`, name];
                        return [value, name];
                      }}
                    />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: "11px" }} />
                    <Bar dataKey="thisYear" fill="#6366f1" name="This Year" radius={[3, 3, 0, 0]} />
                    <Bar
                      dataKey="lastYear"
                      fill="#6366f1"
                      fillOpacity={0.3}
                      name="Last Year"
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="bg-card border border-border rounded-xl p-5"
            >
              <h3 className="text-sm font-semibold mb-1">Top Keywords</h3>
              <p className="text-xs text-muted-foreground mb-4">Most mentioned terms in reviews</p>
              {keywordsLoading ? (
                <div className="space-y-2.5">
                  {Array.from({ length: 7 }).map((_, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <div className="w-20 h-3 bg-muted/50 rounded animate-pulse" />
                      <div className="flex-1 h-2 bg-muted/40 rounded-full animate-pulse" />
                      <div className="w-6 h-3 bg-muted/50 rounded animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : keywords.length === 0 ? (
                <EmptyChart label="No keyword data yet" />
              ) : (
                <div className="space-y-2.5">
                  {keywords.slice(0, 8).map((kw, i) => {
                    const max = keywords[0]?.count || 1;
                    const pct = Math.round((kw.count / max) * 100);
                    const color =
                      kw.sentiment === "positive"
                        ? "#22c55e"
                        : kw.sentiment === "negative"
                        ? "#ef4444"
                        : "#94a3b8";
                    return (
                      <div key={kw.word} className="flex items-center gap-3">
                        <span className="text-xs text-muted-foreground w-20 truncate capitalize" title={`Mentioned on: ${kw.channels.join(", ")}`}>
                          {kw.word}
                        </span>
                        <div className="flex-1 bg-muted rounded-full h-2 overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={{ delay: 0.5 + i * 0.05, duration: 0.5 }}
                            className="h-full rounded-full"
                            style={{ background: color }}
                          />
                        </div>
                        <span className="text-xs font-medium text-foreground w-6 text-right">
                          {kw.count}
                        </span>
                        <div className="flex items-center gap-0.5 w-12 flex-shrink-0" title={`Mentioned on: ${kw.channels.join(", ")}`}>
                          {kw.channels.includes("google") && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
                          {kw.channels.includes("booking") && <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />}
                          {kw.channels.includes("expedia") && <span className="w-1.5 h-1.5 rounded-full bg-violet-500" />}
                          {kw.channels.includes("agoda") && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />}
                          {kw.channels.includes("tripadvisor") && <span className="w-1.5 h-1.5 rounded-full bg-green-500" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          </div>

          {/* AI Insights — shown only when there's real data */}
          {summary && summary.totalReviews > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.45 }}
              className="bg-gradient-to-br from-indigo-50 to-purple-50 dark:from-indigo-900/10 dark:to-purple-900/10 border border-indigo-100 dark:border-indigo-900/30 rounded-xl p-5"
            >
              <div className="flex items-center gap-2 mb-4">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
                  <Sparkles className="w-3.5 h-3.5 text-white" />
                </div>
                <h3 className="text-sm font-semibold">AI Analytics Insights</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  {
                    icon: TrendingUp,
                    color: "text-green-500",
                    bg: "bg-green-100 dark:bg-green-900/30",
                    title: "Review Growth",
                    text:
                      summary.reviewGrowth >= 0
                        ? `Review volume is up ${Math.round(summary.reviewGrowth)}% compared to the previous period. Keep engaging with guests to maintain momentum.`
                        : `Review volume is down ${Math.abs(Math.round(summary.reviewGrowth))}% compared to the previous period. Consider launching a review collection campaign.`,
                  },
                  {
                    icon: MessageSquare,
                    color: "text-blue-500",
                    bg: "bg-blue-100 dark:bg-blue-900/30",
                    title: "Reply Rate",
                    text:
                      summary.replyRate >= 80
                        ? `Your reply rate of ${Math.round(summary.replyRate)}% is excellent. Properties with 80%+ reply rates typically see higher trust scores.`
                        : `Your reply rate is ${Math.round(summary.replyRate)}%. Aim for 80%+ by using AI-generated replies to respond faster.`,
                  },
                  {
                    icon: Star,
                    color: "text-amber-500",
                    bg: "bg-amber-100 dark:bg-amber-900/30",
                    title: "Rating Health",
                    text:
                      summary.averageRating >= 4.5
                        ? `Excellent average rating of ${summary.averageRating.toFixed(1)}. You're in the top tier — focus on maintaining consistency.`
                        : `Your average rating is ${summary.averageRating.toFixed(1)}. Focus on addressing negative feedback patterns to push above 4.5.`,
                  },
                  {
                    icon: summary.negativeCount > summary.positiveCount * 0.2 ? TrendingDown : TrendingUp,
                    color:
                      summary.negativeCount > summary.positiveCount * 0.2
                        ? "text-red-500"
                        : "text-green-500",
                    bg:
                      summary.negativeCount > summary.positiveCount * 0.2
                        ? "bg-red-100 dark:bg-red-900/30"
                        : "bg-green-100 dark:bg-green-900/30",
                    title: "Sentiment Overview",
                    text: `${summary.positiveCount} positive, ${summary.neutralCount} neutral, ${summary.negativeCount} negative reviews. ${
                      summary.negativeCount > 0
                        ? "Reply to negative reviews within 24 hours to demonstrate responsiveness."
                        : "Great sentiment balance — keep responding to positive reviews too!"
                    }`,
                  },
                ].map((insight, i) => {
                  const Icon = insight.icon;
                  return (
                    <div
                      key={i}
                      className="flex gap-3 p-3 bg-white/60 dark:bg-gray-900/40 rounded-lg"
                    >
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${insight.bg}`}
                      >
                        <Icon className={`w-4 h-4 ${insight.color}`} />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-foreground mb-0.5">
                          {insight.title}
                        </p>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          {insight.text}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}
        </>
      )}
    </div>
  );
}
