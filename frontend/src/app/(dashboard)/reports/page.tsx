"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Star, MessageSquare, Clock, ThumbsUp, ThumbsDown, Download,
  Loader2, WifiOff, FileText, TrendingUp,
} from "lucide-react";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import { StatsCard } from "@/components/ui/StatsCard";
import { analyticsApi } from "@/lib/api";

// Same RangeKey vocabulary as Dashboard / Super Admin Dashboard / Analytics —
// one selector, and every widget on this page reads from it (no repeat of
// the old Analytics-page bug where only some widgets followed the selector).
const RANGES = [
  { key: "7d",        label: "Last 7 Days" },
  { key: "15d",       label: "Last 15 Days" },
  { key: "thisMonth", label: "This Month" },
  { key: "lastMonth", label: "Last Month" },
  { key: "thisYear",  label: "This Year" },
  { key: "lastYear",  label: "Last Year" },
  { key: "all",       label: "All Time" },
] as const;
type RangeKey = typeof RANGES[number]["key"];

const CHANNELS = [
  { key: "google",      label: "Google" },
  { key: "booking",     label: "Booking.com" },
  { key: "expedia",     label: "Expedia" },
  { key: "agoda",       label: "Agoda" },
  { key: "tripadvisor", label: "TripAdvisor" },
] as const;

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

interface Summary extends ChannelSummary {
  totalReviewsAllTime: number;
  reviewGrowth: number;
  channels?: Record<(typeof CHANNELS)[number]["key"], ChannelSummary>;
}

interface RatingDist {
  rating: number;
  count: number;
  percentage: number;
  google: number;
  booking: number;
  expedia: number;
  agoda: number;
  tripadvisor: number;
}

interface TrendPoint {
  date: string;
  reviews: number;
  avgRating: number;
}

interface Keyword {
  word: string;
  count: number;
  sentiment: "positive" | "negative" | "neutral";
  channels: string[];
}

function formatReplyTime(hours: number | null): string {
  if (hours == null) return "—";
  if (hours < 24) return `${hours}h`;
  return `${Math.round((hours / 24) * 10) / 10}d`;
}

export default function ReportsPage() {
  const [range, setRange] = useState<RangeKey>("7d");
  const [exporting, setExporting] = useState(false);
  const rangeLabel = RANGES.find((r) => r.key === range)?.label ?? "Last 7 Days";

  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ["reports-summary", range],
    queryFn: () => analyticsApi.getSummary({ range }).then((r) => r.data.data as Summary),
    retry: 1,
  });

  const { data: ratingDist, isLoading: ratingLoading } = useQuery({
    queryKey: ["reports-rating-distribution", range],
    queryFn: () => analyticsApi.getRatingDistribution({ range }).then((r) => r.data.data as RatingDist[]),
    enabled: (summary?.totalReviewsAllTime ?? 0) > 0,
    retry: 1,
  });

  // Fixed 12-month trend, same as Analytics — a trend line inherently spans
  // longer than any single "last 7 days"-style range, so it deliberately
  // doesn't follow the selector above (labeled explicitly, not implied).
  const { data: trends, isLoading: trendsLoading } = useQuery({
    queryKey: ["reports-trends"],
    queryFn: () => analyticsApi.getTrends("1y").then((r) => r.data.data as TrendPoint[]),
    enabled: (summary?.totalReviewsAllTime ?? 0) > 0,
    retry: 1,
  });

  const { data: keywords, isLoading: keywordsLoading } = useQuery({
    queryKey: ["reports-keywords"],
    queryFn: () => analyticsApi.getKeywords().then((r) => r.data.data as Keyword[]),
    enabled: (summary?.totalReviewsAllTime ?? 0) > 0,
    retry: 1,
  });

  const hasData = (summary?.totalReviewsAllTime ?? 0) > 0;

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await analyticsApi.exportCsv(range);
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement("a");
      a.href = url;
      a.download = `review-report-${range}-${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success("Report exported");
    } catch {
      toast.error("Export failed");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <FileText className="w-6 h-6 text-blue-500" /> Reports
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Every connected channel — Google, Booking.com, Expedia, Agoda, TripAdvisor — combined into one accurate view.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value as RangeKey)}
            className="px-3 py-2 bg-card border border-border rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {RANGES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
          <button
            onClick={handleExport}
            disabled={exporting || !hasData}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition disabled:opacity-50"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            Export CSV
          </button>
        </div>
      </div>

      {!summaryLoading && !hasData && (
        <div className="rounded-2xl border-2 border-dashed border-border bg-card p-12 text-center">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mb-4">
            <WifiOff className="w-7 h-7 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-semibold text-foreground mb-2">No data yet</h3>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto">
            Reports will populate once a review channel is connected and synced.
          </p>
        </div>
      )}

      {(hasData || summaryLoading) && (
        <>
          {/* Overview */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <StatsCard
              title="Total Reviews"
              value={summaryLoading ? "—" : String(summary?.totalReviews ?? 0)}
              description={rangeLabel}
              icon={Star}
              iconColor="text-amber-500"
              iconBg="bg-amber-50 dark:bg-amber-900/20"
            />
            <StatsCard
              title="Average Rating"
              value={summaryLoading ? "—" : (summary?.averageRating ?? 0).toFixed(1)}
              description={rangeLabel}
              icon={TrendingUp}
              iconColor="text-green-500"
              iconBg="bg-green-50 dark:bg-green-900/20"
            />
            <StatsCard
              title="Reply Rate"
              value={summaryLoading ? "—" : `${Math.round(summary?.replyRate ?? 0)}%`}
              description={`${summary?.repliedCount ?? 0} of ${summary?.totalReviews ?? 0} replied`}
              icon={MessageSquare}
              iconColor="text-blue-500"
              iconBg="bg-blue-50 dark:bg-blue-900/20"
            />
            <StatsCard
              title="Avg Reply Time"
              value={summaryLoading ? "—" : formatReplyTime(summary?.avgReplyTimeHours ?? null)}
              description="Review to reply"
              icon={Clock}
              iconColor="text-cyan-500"
              iconBg="bg-cyan-50 dark:bg-cyan-900/20"
            />
            <StatsCard
              title="Sentiment Split"
              value={summaryLoading ? "—" : `${summary?.positiveCount ?? 0} / ${summary?.negativeCount ?? 0}`}
              description="Positive / Negative"
              icon={ThumbsUp}
              iconColor="text-emerald-500"
              iconBg="bg-emerald-50 dark:bg-emerald-900/20"
            />
          </div>

          {/* Channel Performance report */}
          <div className="bg-card border border-border rounded-xl p-5">
            <h2 className="text-sm font-semibold text-foreground mb-1">Channel Performance</h2>
            <p className="text-xs text-muted-foreground mb-4">{rangeLabel} — every connected channel, side by side</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground uppercase">
                    <th className="text-left py-2 pr-4">Channel</th>
                    <th className="text-right py-2 px-4">Reviews</th>
                    <th className="text-right py-2 px-4">Avg Rating</th>
                    <th className="text-right py-2 px-4">Positive</th>
                    <th className="text-right py-2 px-4">Negative</th>
                    <th className="text-right py-2 px-4">Reply Rate</th>
                    <th className="text-right py-2 pl-4">Avg Reply Time</th>
                  </tr>
                </thead>
                <tbody>
                  {summaryLoading ? (
                    <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">Loading…</td></tr>
                  ) : (
                    CHANNELS.map(({ key, label }) => {
                      const c = summary?.channels?.[key];
                      return (
                        <tr key={key} className="border-b border-border last:border-0">
                          <td className="py-2.5 pr-4 font-medium text-foreground">{label}</td>
                          <td className="py-2.5 px-4 text-right text-foreground">{c?.totalReviews ?? 0}</td>
                          <td className="py-2.5 px-4 text-right text-muted-foreground">{c && c.totalReviews > 0 ? c.averageRating.toFixed(1) : "—"}</td>
                          <td className="py-2.5 px-4 text-right text-muted-foreground">{c?.positiveCount ?? 0}</td>
                          <td className="py-2.5 px-4 text-right text-muted-foreground">{c?.negativeCount ?? 0}</td>
                          <td className="py-2.5 px-4 text-right text-muted-foreground">{c && c.totalReviews > 0 ? `${Math.round(c.replyRate)}%` : "—"}</td>
                          <td className="py-2.5 pl-4 text-right text-muted-foreground">{formatReplyTime(c?.avgReplyTimeHours ?? null)}</td>
                        </tr>
                      );
                    })
                  )}
                  {!summaryLoading && (
                    <tr className="font-semibold text-foreground">
                      <td className="py-2.5 pr-4">Total</td>
                      <td className="py-2.5 px-4 text-right">{summary?.totalReviews ?? 0}</td>
                      <td className="py-2.5 px-4 text-right">{(summary?.averageRating ?? 0).toFixed(1)}</td>
                      <td className="py-2.5 px-4 text-right">{summary?.positiveCount ?? 0}</td>
                      <td className="py-2.5 px-4 text-right">{summary?.negativeCount ?? 0}</td>
                      <td className="py-2.5 px-4 text-right">{Math.round(summary?.replyRate ?? 0)}%</td>
                      <td className="py-2.5 pl-4 text-right">{formatReplyTime(summary?.avgReplyTimeHours ?? null)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Rating distribution report */}
            <div className="bg-card border border-border rounded-xl p-5">
              <h2 className="text-sm font-semibold text-foreground mb-1">Rating Distribution</h2>
              <p className="text-xs text-muted-foreground mb-4">{rangeLabel}</p>
              {ratingLoading ? (
                <div className="h-48 bg-muted/30 animate-pulse rounded-xl" />
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground uppercase">
                      <th className="text-left py-2 pr-4">Stars</th>
                      <th className="text-right py-2 px-4">Count</th>
                      <th className="text-right py-2 pl-4">% of Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(ratingDist ?? []).map((r) => (
                      <tr key={r.rating} className="border-b border-border last:border-0">
                        <td className="py-2 pr-4 text-foreground">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</td>
                        <td className="py-2 px-4 text-right text-foreground">{r.count}</td>
                        <td className="py-2 pl-4 text-right text-muted-foreground">{r.percentage}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Top keywords report */}
            <div className="bg-card border border-border rounded-xl p-5">
              <h2 className="text-sm font-semibold text-foreground mb-1">Top Keywords</h2>
              <p className="text-xs text-muted-foreground mb-4">All time, across every channel</p>
              {keywordsLoading ? (
                <div className="h-48 bg-muted/30 animate-pulse rounded-xl" />
              ) : !keywords || keywords.length === 0 ? (
                <p className="text-sm text-muted-foreground py-8 text-center">No keyword data yet</p>
              ) : (
                <div className="space-y-2">
                  {keywords.slice(0, 10).map((kw) => (
                    <div key={kw.word} className="flex items-center justify-between text-sm">
                      <span className="text-foreground capitalize">{kw.word}</span>
                      <div className="flex items-center gap-2">
                        {kw.sentiment === "positive" ? (
                          <ThumbsUp className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <ThumbsDown className="w-3.5 h-3.5 text-red-500" />
                        )}
                        <span className="text-muted-foreground text-xs">{kw.count} mentions</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 12-month trend */}
          <div className="bg-card border border-border rounded-xl p-5">
            <h2 className="text-sm font-semibold text-foreground mb-1">Review Volume Trend</h2>
            <p className="text-xs text-muted-foreground mb-4">Last 12 months — fixed window, independent of the range selector above</p>
            {trendsLoading ? (
              <div className="h-52 bg-muted/30 animate-pulse rounded-xl" />
            ) : !trends || trends.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">Not enough data for a trend yet</p>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={trends}>
                  <defs>
                    <linearGradient id="reportsTrendGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: "8px", fontSize: "12px" }}
                  />
                  <Area type="monotone" dataKey="reviews" stroke="#6366f1" strokeWidth={2} fill="url(#reportsTrendGrad)" name="Reviews" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </>
      )}
    </div>
  );
}
