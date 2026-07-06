"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Send, Loader2, Check, AlertTriangle, Clock, FileJson, BadgeCheck, RefreshCw, Sparkles } from "lucide-react";
import { bookingComApi, aiApi } from "@/lib/api";

// Booking.com scores are 0-10; the AI endpoint expects the platform's native
// 1-5 scale (same bucketing used everywhere else — Google/Booking.com/Expedia
// analytics all agree on this conversion).
function scoreToFiveScale(score: number): number {
  return Math.min(5, Math.max(1, Math.ceil(score / 2)));
}

const MAX_REPLY_LENGTH = 4000;

const CATEGORY_SCORES: { key: string; label: string }[] = [
  { key: "cleanScore", label: "Clean" },
  { key: "facilitiesScore", label: "Facilities" },
  { key: "locationScore", label: "Location" },
  { key: "servicesScore", label: "Services" },
  { key: "staffScore", label: "Staff" },
  { key: "valueScore", label: "Value" },
];

export default function BookingReviewDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const [replyText, setReplyText] = useState("");

  const { data: review, isLoading } = useQuery({
    queryKey: ["booking-review", id],
    queryFn: () => bookingComApi.getReview(id).then((r) => r.data.data),
  });

  useEffect(() => {
    if (review?.replyText) setReplyText(review.replyText);
  }, [review?.replyText]);

  const replyMutation = useMutation({
    mutationFn: (text: string) => bookingComApi.reply(id, text),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["booking-review", id] });
      qc.invalidateQueries({ queryKey: ["booking-reviews"] });
      if (res.data.success) toast.success(res.data.message || "Reply posted to Booking.com");
      else toast.error(res.data.message || "Booking.com rejected the reply");
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || "Failed to save reply"),
  });

  const refreshMutation = useMutation({
    mutationFn: () => bookingComApi.refreshReview(id),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["booking-review", id] });
      qc.invalidateQueries({ queryKey: ["booking-reviews"] });
      toast.success(res.data.message || "Refreshed from Booking.com");
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || "Failed to refresh from Booking.com"),
  });

  const generateMutation = useMutation({
    mutationFn: () => {
      const reviewText = [review.headline, review.positiveReview, review.negativeReview].filter(Boolean).join("\n\n");
      return aiApi.generateReply({
        reviewText,
        rating: scoreToFiveScale(review.overallScore),
        reviewerName: review.guestName,
        tone: "professional",
        reviewId: id,
        channel: "booking",
      });
    },
    onSuccess: (res) => {
      setReplyText(res.data.data.reply);
      const src = res.data.data.source === "nvidia_nim" ? "NVIDIA NIM" : res.data.data.source === "openai" ? "OpenAI" : "template";
      toast.success(`AI reply generated via ${src}`);
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || "AI generation failed — check AI settings"),
  });

  if (isLoading || !review) {
    return <div className="p-8 max-w-4xl mx-auto"><div className="h-64 rounded-2xl bg-muted/30 animate-pulse" /></div>;
  }

  const isScoreOnly = !review.positiveReview?.trim() && !review.negativeReview?.trim();
  const trimmed = replyText.trim();
  const isEmpty = trimmed.length === 0;
  const isTooLong = trimmed.length > MAX_REPLY_LENGTH;
  const isDuplicate = !!review.replyText && review.replyText.trim() === trimmed;
  const canSubmit = !isEmpty && !isTooLong && !isDuplicate && !review.isReplied && !isScoreOnly && !replyMutation.isPending;

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <button onClick={() => router.back()} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <button
          onClick={() => refreshMutation.mutate()}
          disabled={refreshMutation.isPending}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-medium hover:bg-muted disabled:opacity-50 transition"
        >
          {refreshMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Refresh from Booking.com
        </button>
      </div>

      <div className="rounded-2xl border border-border bg-card p-6 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
              {review.guestName}
              {review.isGenius && <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-600"><BadgeCheck className="w-3 h-3" /> Genius</span>}
            </h1>
            <p className="text-sm text-muted-foreground">{new Date(review.createdTimestamp).toLocaleString()}</p>
          </div>
          <span className="text-2xl font-bold text-amber-600">{review.overallScore}/10</span>
        </div>

        {review.headline && <p className="text-lg font-semibold text-foreground">{review.headline}</p>}

        <div className="grid sm:grid-cols-2 gap-3 text-sm">
          <Field label="Review ID" value={review.reviewId} />
          <Field label="Reservation ID" value={review.reservationId || "-"} />
          <Field label="Country" value={review.countryCode || "-"} />
          <Field label="Language" value={review.languageCode || "-"} />
          <Field label="Last Changed" value={new Date(review.lastChangedTimestamp).toLocaleString()} />
          <Field label="Hotel ID" value={review.hotelId} />
        </div>

        {CATEGORY_SCORES.some((c) => review[c.key] != null) && (
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {CATEGORY_SCORES.map((c) => (
              <div key={c.key} className="text-center p-2 rounded-xl bg-muted/40">
                <p className="text-[10px] text-muted-foreground uppercase">{c.label}</p>
                <p className="text-sm font-semibold text-foreground">{review[c.key] ?? "-"}</p>
              </div>
            ))}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-800">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Positive Review</p>
            <p className="text-sm text-emerald-800 dark:text-emerald-300">{review.positiveReview || "—"}</p>
          </div>
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800">
            <p className="text-xs font-semibold text-red-700 dark:text-red-400 mb-1">Negative Review</p>
            <p className="text-sm text-red-800 dark:text-red-300">{review.negativeReview || "—"}</p>
          </div>
        </div>
      </div>

      {/* Reply */}
      <div className="rounded-2xl border border-border bg-card p-6 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-foreground">Manager Reply</p>
          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${review.isReplied ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"}`}>
            {review.isReplied ? "Replied" : "Not replied"}
          </span>
        </div>

        {review.replyTimestamp && <p className="text-xs text-muted-foreground">Submitted {new Date(review.replyTimestamp).toLocaleString()} — Booking.com moderates replies before they appear publicly.</p>}

        {isScoreOnly ? (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 text-sm text-amber-700 dark:text-amber-400">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            This review has a score but no written comments — Booking.com does not allow replies to score-only reviews.
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-muted-foreground">Reply text</label>
              <button
                onClick={() => generateMutation.mutate()}
                disabled={review.isReplied || generateMutation.isPending}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-violet-200 dark:border-violet-700 text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-900/20 text-xs font-medium transition disabled:opacity-50"
                title="Generate a reply from this review's content using AI"
              >
                {generateMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {generateMutation.isPending ? "Generating…" : "Generate AI Reply"}
              </button>
            </div>
            <textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              rows={5}
              maxLength={MAX_REPLY_LENGTH + 200}
              disabled={review.isReplied}
              placeholder="Write your reply to this guest, or click Generate AI Reply…"
              className="w-full px-3 py-2.5 text-sm rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-none disabled:opacity-60"
            />
            <div className="flex items-center justify-between text-xs">
              <span className={isTooLong ? "text-red-500" : "text-muted-foreground"}>{trimmed.length} / {MAX_REPLY_LENGTH}</span>
              {isDuplicate && !review.isReplied && <span className="text-amber-600 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Identical to the current reply</span>}
            </div>

            <button
              onClick={() => replyMutation.mutate(trimmed)}
              disabled={!canSubmit}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-sm font-medium hover:opacity-90 disabled:opacity-50 transition"
            >
              {replyMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {review.isReplied ? "Already posted to Booking.com" : replyMutation.isPending ? "Sending…" : "Send Reply"}
            </button>
          </>
        )}
      </div>

      {/* Sync history / audit log / API response */}
      <div className="rounded-2xl border border-border bg-card p-6 space-y-3">
        <p className="text-sm font-semibold text-foreground flex items-center gap-2"><Clock className="w-4 h-4" /> Sync History & Audit Log</p>
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {(review.logs ?? []).length === 0 && <p className="text-sm text-muted-foreground">No events recorded yet.</p>}
          {(review.logs ?? []).map((log: any) => (
            <details key={log.id} className="rounded-xl border border-border p-3">
              <summary className="cursor-pointer flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 font-medium text-foreground">
                  {log.success ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <AlertTriangle className="w-3.5 h-3.5 text-red-500" />}
                  {log.event}
                </span>
                <span className="text-xs text-muted-foreground">{new Date(log.createdAt).toLocaleString()}</span>
              </summary>
              <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                {log.message && <p>{log.message}</p>}
                {log.responsePayload && (
                  <div>
                    <p className="flex items-center gap-1 font-medium text-foreground/70"><FileJson className="w-3 h-3" /> API Response</p>
                    <pre className="bg-muted rounded-lg p-2 overflow-x-auto">{formatJson(log.responsePayload)}</pre>
                  </div>
                )}
                {log.requestPayload && (
                  <div>
                    <p className="font-medium text-foreground/70">Request</p>
                    <pre className="bg-muted rounded-lg p-2 overflow-x-auto">{formatJson(log.requestPayload)}</pre>
                  </div>
                )}
              </div>
            </details>
          ))}
        </div>
      </div>

      {/* Raw API Response */}
      {review.rawApiResponse && (
        <div className="rounded-2xl border border-border bg-card p-6 space-y-2">
          <p className="text-sm font-semibold text-foreground flex items-center gap-2"><FileJson className="w-4 h-4" /> Raw API Response</p>
          <pre className="bg-muted rounded-lg p-3 overflow-x-auto text-xs max-h-64">{formatJson(review.rawApiResponse)}</pre>
        </div>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-foreground font-medium">{value}</p>
    </div>
  );
}

function formatJson(raw: string): string {
  try { return JSON.stringify(JSON.parse(raw), null, 2); } catch { return raw; }
}
