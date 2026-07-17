"use client";

import { useState, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  Star, MessageSquare, ThumbsUp, RefreshCw,
  ArrowRight, BarChart3, Settings, Wifi, WifiOff,
  X, Send, Loader2, Copy, Check, Sparkles, ChevronRight,
  AlertTriangle, Bot, Filter,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar,
} from "recharts";
import { StatsCard } from "@/components/ui/StatsCard";
import { SentimentBadge } from "@/components/ui/SentimentBadge";
import { StarRating } from "@/components/ui/StarRating";
import { formatRelativeTime } from "@/lib/utils";
import Link from "next/link";
import { analyticsApi, reviewsApi, aiApi } from "@/lib/api";
import { toast } from "sonner";

const RATING_COLORS = ["#22c55e", "#84cc16", "#eab308", "#f97316", "#ef4444"];
const item = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 } };
const container = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.07 } } };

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

function EmptyWidget({ icon: Icon, title, sub }: { icon: React.ElementType; title: string; sub: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-10 gap-3 text-center">
      <div className="w-12 h-12 rounded-xl bg-muted flex items-center justify-center">
        <Icon className="w-6 h-6 text-muted-foreground" />
      </div>
      <div>
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground mt-0.5 max-w-[200px]">{sub}</p>
      </div>
    </div>
  );
}

interface DrillFilter {
  label: string;
  params: Record<string, string>;
  href: string;
}

// ─── Review Reply Modal ────────────────────────────────────────────────────────

function ReviewModal({ review, onClose }: { review: any; onClose: () => void }) {
  const qc = useQueryClient();
  const [replyText, setReplyText] = useState(review?.reply?.text ?? review?.aiReplies?.[0]?.generatedReply ?? "");
  const [aiTone, setAiTone] = useState("professional");
  const [generatingAI, setGeneratingAI] = useState(false);
  const TONES = ["professional", "friendly", "formal", "luxury", "empathetic"] as const;

  const replyMutation = useMutation({
    mutationFn: (text: string) => reviewsApi.reply(review.id, text),
    onSuccess: () => {
      toast.success("Reply posted!");
      qc.invalidateQueries({ queryKey: ["reviews"] });
      qc.invalidateQueries({ queryKey: ["analytics-summary"] });
      qc.invalidateQueries({ queryKey: ["reviews-recent"] });
      qc.invalidateQueries({ queryKey: ["dashboard-drill"] });
      onClose();
    },
    onError: () => toast.error("Failed to post reply"),
  });

  const handleGenerateAI = async () => {
    setGeneratingAI(true);
    try {
      const res = await aiApi.generateReply({
        reviewText: review.text,
        rating: review.rating,
        reviewerName: review.reviewerName,
        tone: aiTone,
        reviewId: review.id,
      });
      setReplyText(res.data.data.reply);
      const src = res.data.data.source === "nvidia_nim" ? "NVIDIA NIM" : res.data.data.source === "openai" ? "OpenAI" : "template";
      toast.success(`AI reply generated via ${src}`);
    } catch {
      toast.error("AI generation failed — check AI settings");
    } finally {
      setGeneratingAI(false);
    }
  };

  return (
    <>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onClose} className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[60]" />
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 16 }}
        className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      >
        <div className="bg-card rounded-2xl border border-border shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
          <div className="flex items-start gap-3 p-5 border-b border-border">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-400 to-violet-500 flex items-center justify-center text-white font-bold flex-shrink-0">
              {review.reviewerName?.charAt(0)?.toUpperCase() ?? "?"}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-foreground">{review.reviewerName}</p>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <StarRating rating={review.rating} size="sm" />
                <SentimentBadge sentiment={review.sentiment?.toLowerCase()} />
                <span className="text-xs text-muted-foreground">{formatRelativeTime(review.publishedAt)}</span>
              </div>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted transition"><X className="w-4 h-4" /></button>
          </div>

          <div className="p-5 overflow-y-auto flex-1 space-y-4">
            <p className="text-sm text-foreground/90 leading-relaxed">{review.text || "No review text."}</p>

            {review.reply && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-800">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1 flex items-center gap-1">
                  <Check className="w-3 h-3" /> Existing Reply
                </p>
                <p className="text-sm text-emerald-800 dark:text-emerald-300">{review.reply.text}</p>
              </div>
            )}

            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">AI Reply Tone</label>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {TONES.map(t => (
                  <button key={t} onClick={() => setAiTone(t)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${aiTone === t ? "bg-blue-600 text-white" : "border border-border hover:bg-muted"}`}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </button>
                ))}
              </div>
              <button onClick={handleGenerateAI} disabled={generatingAI}
                className="w-full flex items-center justify-center gap-2 py-2 rounded-xl border border-violet-300 dark:border-violet-700 bg-violet-50 dark:bg-violet-900/20 text-violet-700 dark:text-violet-400 text-sm font-medium hover:bg-violet-100 dark:hover:bg-violet-900/30 disabled:opacity-50 transition">
                {generatingAI ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {generatingAI ? "Generating…" : replyText ? "Regenerate AI Reply" : "Generate AI Reply"}
              </button>
            </div>

            <textarea value={replyText} onChange={e => setReplyText(e.target.value)} rows={4}
              placeholder="Write your reply here…"
              className="w-full px-3 py-2.5 text-sm rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none transition" />
          </div>

          <div className="flex gap-2 p-4 border-t border-border">
            {replyText && (
              <button onClick={() => { navigator.clipboard.writeText(replyText); toast.success("Copied!"); }}
                className="p-2 rounded-xl border border-border hover:bg-muted transition"><Copy className="w-4 h-4" /></button>
            )}
            <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-border text-sm font-medium hover:bg-muted transition">Cancel</button>
            <button disabled={!replyText.trim() || replyMutation.isPending} onClick={() => replyMutation.mutate(replyText.trim())}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-sm font-medium hover:opacity-90 disabled:opacity-50 transition">
              {replyMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {replyMutation.isPending ? "Saving…" : "Save Reply"}
            </button>
          </div>
        </div>
      </motion.div>
    </>
  );
}

// ─── Drill-down Drawer ────────────────────────────────────────────────────────

function DrilldownDrawer({
  filter,
  onClose,
  onSelectReview,
}: {
  filter: DrillFilter;
  onClose: () => void;
  onSelectReview: (r: any) => void;
}) {
  const { data, isLoading } = useQuery({
    queryKey: ["dashboard-drill", filter.params],
    queryFn: () => reviewsApi.getAll({ limit: 20, ...filter.params }).then(r => r.data.data),
    staleTime: 30_000,
  });

  const reviews: any[] = data?.reviews ?? [];
  const total: number = data?.total ?? 0;

  return (
    <>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.4 }} exit={{ opacity: 0 }}
        onClick={onClose} className="fixed inset-0 bg-black z-40" />
      <motion.div
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", damping: 28, stiffness: 280 }}
        className="fixed right-0 top-0 h-full w-full max-w-md bg-card border-l border-border shadow-2xl z-50 flex flex-col"
      >
        <div className="flex items-center justify-between p-5 border-b border-border bg-background/80 backdrop-blur-sm shrink-0">
          <div>
            <p className="font-semibold text-foreground">{filter.label}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isLoading ? "Loading…" : `${total} review${total !== 1 ? "s" : ""} — click to reply`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href={filter.href}
              className="text-xs text-blue-500 font-medium flex items-center gap-1 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition">
              View all <ArrowRight className="w-3 h-3" />
            </Link>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted transition"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {isLoading ? (
            Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-24 rounded-xl bg-muted/30 animate-pulse" />)
          ) : reviews.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 gap-3">
              <MessageSquare className="w-10 h-10 text-muted-foreground opacity-30" />
              <p className="text-sm text-muted-foreground">No reviews match this filter</p>
            </div>
          ) : (
            reviews.map((review: any, idx: number) => (
              <motion.button
                key={review.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04 }}
                onClick={() => onSelectReview(review)}
                className="w-full text-left p-4 rounded-xl border border-border bg-background hover:bg-muted/40 hover:border-blue-200 dark:hover:border-blue-700 transition-all group"
              >
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-400 to-violet-500 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                    {review.reviewerName?.charAt(0)?.toUpperCase() ?? "?"}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className="text-sm font-medium text-foreground truncate">{review.reviewerName}</span>
                      <StarRating rating={review.rating} size="sm" />
                      <span className="text-[10px] text-muted-foreground ml-auto">{formatRelativeTime(review.publishedAt)}</span>
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">{review.text || "No review text"}</p>
                    <div className="flex items-center gap-2 mt-2">
                      <SentimentBadge sentiment={review.sentiment?.toLowerCase()} />
                      {review.reply ? (
                        <span className="text-[10px] font-medium text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 px-1.5 py-0.5 rounded-full">Replied</span>
                      ) : review.aiReplies?.[0] ? (
                        <span className="text-[10px] font-medium text-violet-600 bg-violet-50 dark:bg-violet-900/20 px-1.5 py-0.5 rounded-full flex items-center gap-1"><Sparkles className="w-2.5 h-2.5" />AI draft</span>
                      ) : (
                        <span className="text-[10px] font-medium text-amber-600 bg-amber-50 dark:bg-amber-900/20 px-1.5 py-0.5 rounded-full">Needs reply</span>
                      )}
                      <ChevronRight className="w-3.5 h-3.5 text-muted-foreground ml-auto opacity-0 group-hover:opacity-100 transition" />
                    </div>
                  </div>
                </div>
              </motion.button>
            ))
          )}
        </div>
      </motion.div>
    </>
  );
}

// ─── Custom Pie Tooltip ───────────────────────────────────────────────────────

function PieTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-popover border border-border rounded-lg p-3 shadow-lg text-xs">
      <p className="font-semibold">{payload[0].name}: {payload[0].value}</p>
      <p className="text-muted-foreground text-[10px] mt-0.5">Click slice to explore →</p>
    </div>
  );
}

function BarTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-popover border border-border rounded-lg p-3 shadow-lg text-xs">
      <p className="font-semibold">{payload[0].payload.rating}: {payload[0].value} reviews</p>
      <p className="text-muted-foreground text-[10px] mt-0.5">Click bar to explore →</p>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const [drillFilter, setDrillFilter] = useState<DrillFilter | null>(null);
  const [selectedReview, setSelectedReview] = useState<any | null>(null);
  const [range, setRange] = useState<RangeKey>("7d");

  // queryKey includes `range` so switching the selector triggers a fresh
  // fetch and the stat cards / rating chart update immediately.
  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ["analytics-summary", range],
    queryFn: () => analyticsApi.getSummary({ range }).then(r => r.data.data),
    staleTime: 60_000,
    retry: 1,
  });

  const { data: trendsRaw, isLoading: trendsLoading } = useQuery({
    queryKey: ["analytics-trends", "1y"],
    queryFn: () => analyticsApi.getTrends("1y").then(r => r.data.data as any[]),
    staleTime: 60_000,
    retry: 1,
  });

  const { data: ratingDist, isLoading: ratingLoading } = useQuery({
    queryKey: ["analytics-rating-distribution", range],
    queryFn: () => analyticsApi.getRatingDistribution({ range }).then(r => r.data.data as any[]),
    staleTime: 60_000,
    retry: 1,
  });

  const { data: reviewsData, isLoading: reviewsLoading } = useQuery({
    queryKey: ["reviews-recent"],
    queryFn: () => reviewsApi.getAll({ limit: 5, sortBy: "publishedAt", sortOrder: "desc" }).then(r => r.data.data),
    staleTime: 30_000,
    retry: 1,
  });

  // Lifetime total (not the range-scoped totalReviews) — so a tenant with
  // real historical reviews but none in, say, the last 7 days still sees
  // their normal dashboard instead of the "no reviews yet" onboarding banner.
  const hasData = (summary?.totalReviewsAllTime ?? 0) > 0;
  const recentReviews: any[] = reviewsData?.reviews ?? [];
  const unreplied: number = summary?.unrepliedCount ?? 0;

  const ratingChartData = (ratingDist ?? []).map((r: any) => ({
    rating: `${r.rating}★`,
    ratingNum: r.rating,
    count: r.count,
    fill: RATING_COLORS[5 - r.rating] ?? RATING_COLORS[4],
  }));

  const sentimentData = summary
    ? [
        { name: "Positive", value: summary.positiveCount, fill: "#22c55e", key: "positive" },
        { name: "Neutral",  value: summary.neutralCount,  fill: "#94a3b8", key: "neutral"  },
        { name: "Negative", value: summary.negativeCount, fill: "#ef4444", key: "negative" },
      ]
    : [];

  const trendChartData = (trendsRaw ?? []).map((t: any) => ({
    ...t,
    date: (() => { try { return new Date(t.date + "-01").toLocaleDateString("en-US", { month: "short" }); } catch { return t.date; } })(),
  }));

  const openDrill = useCallback((filter: DrillFilter) => {
    setSelectedReview(null);
    setDrillFilter(filter);
  }, []);

  const rangeLabel = RANGES.find((r) => r.key === range)?.label ?? "Last 7 Days";

  const statConfigs: Array<{
    title: string; value: string | number; description: string;
    icon: LucideIcon; iconColor: string; iconBg: string;
    filter: DrillFilter;
  }> = [
    {
      title: "Reviews", value: summary?.totalReviews ?? 0, description: rangeLabel,
      icon: MessageSquare, iconColor: "text-blue-500", iconBg: "bg-blue-50 dark:bg-blue-900/20",
      filter: { label: "All Reviews", params: { sortBy: "publishedAt", sortOrder: "desc" }, href: "/reviews" },
    },
    {
      title: "Average Rating", value: summary?.averageRating ? Number(summary.averageRating).toFixed(1) : "—", description: rangeLabel,
      icon: Star, iconColor: "text-amber-500", iconBg: "bg-amber-50 dark:bg-amber-900/20",
      filter: { label: "Top Rated Reviews", params: { sortBy: "rating", sortOrder: "desc" }, href: "/reviews" },
    },
    {
      title: "Positive Reviews", value: summary?.positiveCount ?? 0, description: rangeLabel,
      icon: ThumbsUp, iconColor: "text-green-500", iconBg: "bg-green-50 dark:bg-green-900/20",
      filter: { label: "Positive Reviews", params: { sentiment: "positive" }, href: "/reviews" },
    },
    {
      title: "Needs Reply", value: unreplied, description: rangeLabel,
      icon: AlertTriangle, iconColor: "text-violet-500", iconBg: "bg-violet-50 dark:bg-violet-900/20",
      filter: { label: "Reviews Awaiting Reply", params: { hasReply: "false" }, href: "/reviews" },
    },
  ];

  return (
    <div className="p-6 md:p-8 space-y-8 max-w-7xl mx-auto">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {hasData
              ? "Click any card, chart, or review to explore and reply"
              : "Connect Google Business Profile to see live data"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hasData && (
            <select
              value={range}
              onChange={(e) => setRange(e.target.value as RangeKey)}
              className="px-3 py-1.5 bg-card border border-border rounded-xl text-xs font-medium text-muted-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            >
              {RANGES.map((r) => (
                <option key={r.key} value={r.key}>{r.label}</option>
              ))}
            </select>
          )}
          {hasData && unreplied > 0 && (
            <Link href="/automation"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-3 py-1.5 rounded-full hover:bg-amber-100 dark:hover:bg-amber-900/30 transition">
              <Bot className="w-3.5 h-3.5" />
              {unreplied} pending — review in Automation
            </Link>
          )}
          {hasData ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 px-3 py-1.5 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live data
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 bg-amber-50 dark:bg-amber-900/20 px-3 py-1.5 rounded-full">
              <WifiOff className="w-3 h-3" /> No data yet
            </span>
          )}
        </div>
      </div>

      {/* Setup banner */}
      {!summaryLoading && !hasData && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border-2 border-dashed border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-900/10 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center flex-shrink-0">
              <WifiOff className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <p className="font-semibold text-amber-900 dark:text-amber-400">No reviews in the database yet</p>
              <p className="text-sm text-amber-700 dark:text-amber-500 mt-0.5">Add your Google API credentials in <strong>Settings</strong>, then sync via <strong>Integrations</strong>.</p>
            </div>
          </div>
          <div className="flex gap-2 flex-shrink-0">
            <Link href="/settings" className="px-3 py-1.5 rounded-lg border border-amber-300 text-amber-700 dark:text-amber-400 text-xs font-medium hover:bg-amber-100 dark:hover:bg-amber-900/30 transition">Settings</Link>
            <Link href="/integrations" className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 transition">Connect Google</Link>
          </div>
        </motion.div>
      )}

      {/* Stat cards — clickable */}
      <motion.div variants={container} initial="hidden" animate="show" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryLoading ? (
          Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-28 rounded-2xl bg-muted/30 animate-pulse" />)
        ) : (
          statConfigs.map((card, i) => (
            <motion.div
              key={card.title}
              variants={item}
              onClick={() => hasData && openDrill(card.filter)}
              className={`relative transition-all duration-200 ${hasData ? "cursor-pointer hover:-translate-y-1 hover:shadow-lg" : ""}`}
            >
              <StatsCard
                title={card.title}
                value={card.value}
                description={card.description}
                icon={card.icon}
                iconColor={card.iconColor}
                iconBg={card.iconBg}
                index={i}
              />
              {hasData && (
                <div className="absolute bottom-2 right-3 flex items-center gap-1 text-[10px] text-muted-foreground/50">
                  <Filter className="w-2.5 h-2.5" /> click to drill down
                </div>
              )}
            </motion.div>
          ))
        )}
      </motion.div>

      {/* Charts + recent reviews */}
      {hasData && (
        <>
          <div className="grid lg:grid-cols-3 gap-6">
            {/* Trend chart */}
            <div className="lg:col-span-2 rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="mb-4">
                <h2 className="font-semibold text-foreground text-sm">Review Trend (12 months)</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Hover data points to see monthly breakdown</p>
              </div>
              {trendsLoading ? (
                <div className="h-52 bg-muted/30 animate-pulse rounded-xl" />
              ) : trendChartData.length === 0 ? (
                <EmptyWidget icon={BarChart3} title="No trend data" sub="More reviews needed to build the chart" />
              ) : (
                <ResponsiveContainer width="100%" height={210}>
                  <AreaChart data={trendChartData}>
                    <defs>
                      <linearGradient id="reviewGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%"  stopColor="#6366f1" stopOpacity={0.15} />
                        <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.06} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={28} />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        return (
                          <div className="bg-popover border border-border rounded-xl p-3 shadow-xl text-xs">
                            <p className="font-semibold mb-2 text-foreground">{label}</p>
                            <p className="text-muted-foreground">Reviews: <span className="font-bold text-foreground">{payload[0]?.value}</span></p>
                            {payload[1] && <p className="text-muted-foreground mt-0.5">Avg Rating: <span className="font-bold text-foreground">{Number(payload[1]?.value).toFixed(1)}</span></p>}
                          </div>
                        );
                      }}
                    />
                    <Area type="monotone" dataKey="reviews" stroke="#6366f1" strokeWidth={2} fill="url(#reviewGrad)" name="Reviews"
                      dot={{ r: 3, fill: "#6366f1", strokeWidth: 0 }}
                      activeDot={{ r: 5, fill: "#6366f1", strokeWidth: 2, stroke: "#fff" }} />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Sentiment pie */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="mb-4">
                <h2 className="font-semibold text-foreground text-sm">Sentiment Split</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Click a slice or legend to explore</p>
              </div>
              {ratingLoading ? (
                <div className="h-52 bg-muted/30 animate-pulse rounded-xl" />
              ) : sentimentData.every(s => s.value === 0) ? (
                <EmptyWidget icon={BarChart3} title="No sentiment data" sub="Data appears after reviews are synced" />
              ) : (
                <>
                  <ResponsiveContainer width="100%" height={160}>
                    <PieChart>
                      <Pie
                        data={sentimentData}
                        cx="50%" cy="50%"
                        innerRadius={45} outerRadius={72}
                        paddingAngle={3}
                        dataKey="value"
                        style={{ cursor: "pointer" }}
                        onClick={(data: any) => {
                          if (data?.key) {
                            openDrill({ label: `${data.name} Reviews`, params: { sentiment: data.key }, href: "/reviews" });
                          }
                        }}
                      >
                        {sentimentData.map((e, i) => <Cell key={i} fill={e.fill} stroke="none" />)}
                      </Pie>
                      <Tooltip content={<PieTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="flex justify-center gap-3 mt-2 flex-wrap">
                    {sentimentData.map(s => (
                      <button key={s.name}
                        onClick={() => openDrill({ label: `${s.name} Reviews`, params: { sentiment: s.key }, href: "/reviews" })}
                        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
                        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: s.fill }} />
                        {s.name}: <span className="font-semibold text-foreground">{s.value}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="grid lg:grid-cols-5 gap-6">
            {/* Rating distribution */}
            <div className="lg:col-span-2 rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="mb-4">
                <h2 className="font-semibold text-foreground text-sm">Rating Distribution</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Click any bar to see those reviews</p>
              </div>
              {ratingLoading ? (
                <div className="h-44 bg-muted/30 animate-pulse rounded-xl" />
              ) : (
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart
                    data={ratingChartData}
                    layout="vertical"
                    barCategoryGap={6}
                    style={{ cursor: "pointer" }}
                    onClick={(data: any) => {
                      const payload = data?.activePayload?.[0]?.payload;
                      if (payload) {
                        openDrill({
                          label: `${payload.ratingNum}★ Reviews`,
                          params: { rating: String(payload.ratingNum) },
                          href: "/reviews",
                        });
                      }
                    }}
                  >
                    <XAxis type="number" hide />
                    <YAxis dataKey="rating" type="category" tick={{ fontSize: 11 }} width={28} tickLine={false} axisLine={false} />
                    <Tooltip content={<BarTooltip />} cursor={{ fill: "rgba(99,102,241,0.06)" }} />
                    <Bar dataKey="count" radius={[0, 6, 6, 0]} name="Reviews">
                      {ratingChartData.map((e, i) => <Cell key={i} fill={e.fill} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Recent reviews */}
            <div className="lg:col-span-3 rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-semibold text-foreground text-sm">Recent Reviews</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">Click a review to reply or generate AI reply</p>
                </div>
                <Link href="/reviews" className="text-xs text-blue-500 hover:underline flex items-center gap-1">
                  View all <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              {reviewsLoading ? (
                <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-16 bg-muted/30 animate-pulse rounded-xl" />)}</div>
              ) : recentReviews.length === 0 ? (
                <EmptyWidget icon={MessageSquare} title="No reviews yet" sub="Reviews will appear here after your first sync" />
              ) : (
                <div className="space-y-1.5">
                  {recentReviews.map((review: any) => (
                    <button key={review.id} onClick={() => setSelectedReview(review)}
                      className="w-full text-left flex items-start gap-3 p-3 rounded-xl border border-transparent hover:bg-muted/40 hover:border-blue-200 dark:hover:border-blue-700 transition-all group">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-400 to-violet-500 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                        {review.reviewerName?.charAt(0)?.toUpperCase() ?? "?"}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                          <span className="text-sm font-medium text-foreground truncate">{review.reviewerName}</span>
                          <StarRating rating={review.rating} size="sm" />
                          <SentimentBadge sentiment={review.sentiment?.toLowerCase()} className="ml-auto" />
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-1">{review.text || "No review text"}</p>
                        <div className="flex items-center gap-2 mt-1">
                          <p className="text-[10px] text-muted-foreground/60">{formatRelativeTime(review.publishedAt)}</p>
                          {review.reply ? (
                            <span className="text-[10px] font-medium text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 px-1.5 py-0.5 rounded-full flex items-center gap-0.5"><Check className="w-2.5 h-2.5" /> Replied</span>
                          ) : review.aiReplies?.[0] ? (
                            <span className="text-[10px] font-medium text-violet-600 bg-violet-50 dark:bg-violet-900/20 px-1.5 py-0.5 rounded-full flex items-center gap-0.5"><Sparkles className="w-2.5 h-2.5" /> AI draft</span>
                          ) : (
                            <span className="text-[10px] font-medium text-amber-600 bg-amber-50 dark:bg-amber-900/20 px-1.5 py-0.5 rounded-full">Needs reply</span>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition flex-shrink-0 mt-1.5" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Step cards */}
      {!summaryLoading && !hasData && (
        <div className="grid sm:grid-cols-3 gap-4">
          {[
            { icon: Settings,  title: "1. Add API Keys",   sub: "Go to Settings and enter your Google API credentials and optional OpenAI key.", href: "/settings" },
            { icon: Wifi,      title: "2. Connect Google", sub: "Go to Integrations and connect your Google Business Profile via OAuth.",       href: "/integrations" },
            { icon: RefreshCw, title: "3. Sync Reviews",   sub: "Trigger a manual sync — all your Google reviews will be imported.",             href: "/integrations" },
          ].map(step => {
            const Icon = step.icon;
            return (
              <Link key={step.title} href={step.href}
                className="group rounded-2xl border border-border bg-card p-5 hover:shadow-md hover:border-blue-300 transition-all">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center mb-3 group-hover:bg-blue-100 transition">
                  <Icon className="w-5 h-5 text-blue-500" />
                </div>
                <p className="font-semibold text-foreground text-sm">{step.title}</p>
                <p className="text-xs text-muted-foreground mt-1">{step.sub}</p>
              </Link>
            );
          })}
        </div>
      )}

      {/* Drill-down drawer */}
      <AnimatePresence>
        {drillFilter && !selectedReview && (
          <DrilldownDrawer
            filter={drillFilter}
            onClose={() => setDrillFilter(null)}
            onSelectReview={r => setSelectedReview(r)}
          />
        )}
      </AnimatePresence>

      {/* Review reply modal */}
      <AnimatePresence>
        {selectedReview && (
          <ReviewModal
            review={selectedReview}
            onClose={() => setSelectedReview(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
