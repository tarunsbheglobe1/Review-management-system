"use client";

import { useState, Fragment } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Search, RefreshCw, Star, ChevronLeft, ChevronRight, Loader2, MessageSquare, ChevronDown, Send, Sparkles, ShieldOff,
} from "lucide-react";
import { tripAdvisorApi, aiApi } from "@/lib/api";

interface TripAdvisorReview {
  id: string;
  guestName: string;
  title: string | null;
  reviewText: string;
  rating: number;
  stayDate: string | null;
  submittedAt: string;
  replyText: string | null;
  isReplied: boolean;
  isEligibleForResponse: boolean;
}

export default function TripAdvisorReviewsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [replyStatus, setReplyStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["tripadvisor-reviews", search, replyStatus, page],
    queryFn: () =>
      tripAdvisorApi
        .getReviews({ page, limit: 20, search: search || undefined, replyStatus: replyStatus !== "all" ? replyStatus : undefined })
        .then((r) => r.data.data),
    placeholderData: (prev) => prev,
    retry: (failureCount, err: any) => err?.response?.data?.channelDisabled ? false : failureCount < 3,
  });

  const channelDisabled = (error as any)?.response?.data?.channelDisabled === true;

  const reviews: TripAdvisorReview[] = data?.reviews ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;

  const syncMutation = useMutation({
    mutationFn: () => tripAdvisorApi.sync(),
    onSuccess: (res) => toast.info(res.data.message || "Sync queued"),
    onError: (err: any) => toast.error(err?.response?.data?.error || "Failed to queue sync"),
  });

  const replyMutation = useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) => tripAdvisorApi.reply(id, text),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["tripadvisor-reviews"] });
      setReplyingId(null);
      setReplyText("");
      toast.success(res.data.message || "Reply saved");
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || "Failed to save reply"),
  });

  // AiService always greets with "Dear Guest," on every channel (reviewer
  // names are unreliable on several OTAs — TripAdvisor exposes only an
  // auto-generated Terra username like "Freedom68656072318", not a real
  // name), so the exact value passed here doesn't affect the greeting.
  const generateMutation = useMutation({
    mutationFn: (review: TripAdvisorReview) =>
      aiApi.generateReply({
        reviewText: review.reviewText,
        rating: review.rating,
        reviewerName: "Guest",
        tone: "professional",
        reviewId: review.id,
        channel: "tripadvisor",
      }),
    onSuccess: (res) => {
      setReplyText(res.data.data.reply);
      const src = res.data.data.source === "nvidia_nim" ? "NVIDIA NIM" : res.data.data.source === "openai" ? "OpenAI" : "template";
      toast.success(`AI reply generated via ${src}`);
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || "AI generation failed — check AI settings"),
  });

  const ratingColor = (r: number) => (r >= 4 ? "text-emerald-600" : r >= 3 ? "text-amber-500" : "text-red-500");

  if (channelDisabled) {
    return (
      <div className="p-6 md:p-8 max-w-7xl mx-auto">
        <div className="flex flex-col items-center justify-center gap-3 py-24 text-center border-2 border-dashed border-border rounded-2xl">
          <ShieldOff className="w-10 h-10 text-muted-foreground" />
          <p className="font-semibold text-foreground">TripAdvisor isn't enabled for your account</p>
          <p className="text-sm text-muted-foreground max-w-sm">Contact your Super Admin to activate this channel.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Star className="w-6 h-6 text-amber-500" /> TripAdvisor Reviews
          </h1>
          <p className="text-sm text-muted-foreground mt-1">{total} review{total !== 1 ? "s" : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => refetch()} className="p-2 rounded-xl border border-border hover:bg-muted transition"><RefreshCw className={`w-4 h-4 ${isFetching ? "animate-spin" : ""}`} /></button>
          <button
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-sm font-medium hover:opacity-90 disabled:opacity-60 transition"
          >
            {syncMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            Sync Reviews
          </button>
        </div>
      </div>

      <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-300">
        Reviews sync from TripAdvisor's Terra API (read-only). Replies save locally only; post them via TripAdvisor's Management Center to have them appear publicly.
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search guest name, title, or review text…"
            className="w-full pl-9 pr-4 py-2.5 text-sm rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
        <select value={replyStatus} onChange={(e) => { setReplyStatus(e.target.value); setPage(1); }} className="px-3 py-2.5 text-sm rounded-xl border border-border bg-background">
          <option value="all">All</option>
          <option value="unreplied">Pending Reply</option>
          <option value="replied">Replied</option>
        </select>
      </div>

      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground uppercase">
              <tr>
                <th className="text-left px-4 py-3">Date</th>
                <th className="text-left px-4 py-3">Guest</th>
                <th className="text-left px-4 py-3">Rating</th>
                <th className="text-left px-4 py-3">Title</th>
                <th className="text-left px-4 py-3">Stay Date</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-left px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">Loading…</td></tr>
              ) : reviews.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">No reviews found</td></tr>
              ) : (
                reviews.map((r) => (
                  <Fragment key={r.id}>
                    <tr className="hover:bg-muted/30 transition">
                      <td className="px-4 py-3 whitespace-nowrap">{new Date(r.submittedAt).toLocaleDateString()}</td>
                      <td className="px-4 py-3 font-medium text-foreground">{r.guestName}</td>
                      <td className={`px-4 py-3 font-semibold ${ratingColor(r.rating)}`}>{r.rating}/5</td>
                      <td className="px-4 py-3 max-w-[200px] truncate">{r.title || "-"}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{r.stayDate ? new Date(r.stayDate).toLocaleDateString() : "-"}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.isReplied ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"}`}>
                          {r.isReplied ? "Replied" : "Pending Reply"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => { setReplyingId(replyingId === r.id ? null : r.id); setReplyText(r.replyText || ""); }}
                          disabled={r.isReplied ? false : !r.isEligibleForResponse}
                          title={!r.isReplied && !r.isEligibleForResponse ? "This review is not eligible for a response" : undefined}
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline text-xs font-medium disabled:text-muted-foreground disabled:no-underline"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> {r.isReplied ? "View" : "Reply"}
                          <ChevronDown className={`w-3 h-3 transition ${replyingId === r.id ? "rotate-180" : ""}`} />
                        </button>
                      </td>
                    </tr>
                    {replyingId === r.id && (
                      <tr>
                        <td colSpan={7} className="px-4 py-4 bg-muted/20">
                          <p className="text-sm text-foreground mb-3">{r.reviewText}</p>
                          {r.isReplied ? (
                            <div className="space-y-1.5">
                              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/10 text-sm text-emerald-800 dark:text-emerald-300">{r.replyText}</div>
                              <p className="text-xs text-muted-foreground">Saved here. To make it visible on TripAdvisor's website, also post it via TripAdvisor's Management Center.</p>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <button
                                onClick={() => generateMutation.mutate(r)}
                                disabled={generateMutation.isPending && generateMutation.variables?.id === r.id}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-violet-200 dark:border-violet-800 bg-violet-50 dark:bg-violet-900/20 text-violet-700 dark:text-violet-300 text-xs font-medium hover:bg-violet-100 dark:hover:bg-violet-900/30 disabled:opacity-50 transition"
                              >
                                {generateMutation.isPending && generateMutation.variables?.id === r.id
                                  ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  : <Sparkles className="w-3.5 h-3.5" />}
                                Generate AI Reply
                              </button>
                              <div className="flex gap-2">
                                <textarea
                                  value={replyText}
                                  onChange={(e) => setReplyText(e.target.value)}
                                  placeholder="Write a reply, or click Generate AI Reply…"
                                  rows={2}
                                  className="flex-1 px-3 py-2 text-sm rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                />
                                <button
                                  onClick={() => replyMutation.mutate({ id: r.id, text: replyText })}
                                  disabled={replyMutation.isPending || !replyText.trim()}
                                  className="inline-flex items-center gap-1.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 transition"
                                >
                                  {replyMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                                </button>
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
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
