"use client";

import { useState, useCallback, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  Bot, CheckCircle2, XCircle, Edit3, Star, Sparkles,
  RefreshCw, Filter, ChevronDown, ChevronUp, Loader2,
  AlertCircle, Send, Clock, Zap, Shield, Check, X,
  Settings, BarChart3,
} from "lucide-react";
import { StarRating } from "@/components/ui/StarRating";
import { SentimentBadge } from "@/components/ui/SentimentBadge";
import { formatRelativeTime } from "@/lib/utils";
import { toast } from "sonner";
import { reviewsApi, bookingComApi, expediaApi, aiApi, automationApi, settingsApi } from "@/lib/api";

// ─── Types ────────────────────────────────────────────────────────────────────

type Channel = "google" | "booking" | "expedia";

interface AiReply {
  id: string;
  generatedReply: string;
  tone: string;
  model: string;
  createdAt: string;
  wasUsed: boolean;
}

interface Review {
  id: string;
  channel: Channel;
  reviewerName: string;
  rating: number;
  text: string;
  sentiment: string;
  publishedAt: string;
  aiReplies: AiReply[];
}

const CHANNEL_LABEL: Record<Channel, string> = { google: "Google", booking: "Booking.com", expedia: "Expedia" };

// Each channel posts replies through its own existing endpoint (with its own
// validation — e.g. Booking.com rejects score-only reviews, Expedia checks
// isEligibleForResponse) rather than a new unified one, so those rules stay
// enforced in exactly one place.
function postReplyFor(channel: Channel, reviewId: string, text: string) {
  if (channel === "booking") return bookingComApi.reply(reviewId, text);
  if (channel === "expedia") return expediaApi.reply(reviewId, text);
  return reviewsApi.reply(reviewId, text);
}

// ─── Rule config card ─────────────────────────────────────────────────────────

function RulesPanel() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rules, setRules] = useState({
    autoPostFiveStars: false,
    autoPostFourStars: false,
    requireApprovalBelow: "3",
    notifyOnNegative: true,
    delayMinutes: "0",
  });

  const { data: settingsData } = useQuery({
    queryKey: ["settings"],
    queryFn: () => settingsApi.get().then(r => r.data.data as Record<string, Record<string, string>>),
    staleTime: 30_000,
  });

  // hydrate from settings
  useEffect(() => {
    const s = settingsData?.automation ?? {};
    if (s.autoPostFiveStars !== undefined) setRules(r => ({ ...r, autoPostFiveStars: s.autoPostFiveStars === "true" }));
    if (s.autoPostFourStars !== undefined) setRules(r => ({ ...r, autoPostFourStars: s.autoPostFourStars === "true" }));
    if (s.requireApprovalBelow) setRules(r => ({ ...r, requireApprovalBelow: s.requireApprovalBelow }));
    if (s.notifyOnNegative !== undefined) setRules(r => ({ ...r, notifyOnNegative: s.notifyOnNegative === "true" }));
    if (s.delayMinutes) setRules(r => ({ ...r, delayMinutes: s.delayMinutes }));
  }, [settingsData]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await settingsApi.update("automation", {
        autoPostFiveStars:    String(rules.autoPostFiveStars),
        autoPostFourStars:    String(rules.autoPostFourStars),
        requireApprovalBelow: rules.requireApprovalBelow,
        notifyOnNegative:     String(rules.notifyOnNegative),
        delayMinutes:         rules.delayMinutes,
      });
      qc.invalidateQueries({ queryKey: ["settings"] });
      toast.success("Automation rules saved");
    } catch {
      toast.error("Failed to save rules");
    } finally {
      setSaving(false);
    }
  };

  const Toggle = ({ value, onChange }: { value: boolean; onChange: () => void }) => (
    <button
      onClick={onChange}
      className={`relative w-10 h-5 rounded-full transition-colors flex-shrink-0 ${value ? "bg-blue-500" : "bg-muted"}`}
    >
      <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all ${value ? "left-5" : "left-0.5"}`} />
    </button>
  );

  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between p-5 hover:bg-muted/30 transition-colors text-left"
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center">
            <Settings className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Automation Rules</p>
            <p className="text-xs text-muted-foreground">Configure when AI replies are auto-posted vs queued for approval</p>
          </div>
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-border"
          >
            <div className="p-5 grid sm:grid-cols-2 gap-6">
              {/* Auto-post rules */}
              <div className="space-y-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Auto-Post Rules</p>
                {[
                  { key: "autoPostFiveStars", label: "Auto-post for 5★ reviews", desc: "Instantly post AI reply without approval" },
                  { key: "autoPostFourStars", label: "Auto-post for 4★ reviews", desc: "Instantly post AI reply without approval" },
                ].map(({ key, label, desc }) => (
                  <div key={key} className="flex items-start gap-3">
                    <Toggle
                      value={rules[key as keyof typeof rules] as boolean}
                      onChange={() => setRules(r => ({ ...r, [key]: !r[key as keyof typeof r] }))}
                    />
                    <div>
                      <p className="text-sm font-medium">{label}</p>
                      <p className="text-xs text-muted-foreground">{desc}</p>
                    </div>
                  </div>
                ))}
                <div>
                  <p className="text-sm font-medium mb-1">Require approval for reviews rated below</p>
                  <div className="flex gap-2">
                    {["5", "4", "3", "2"].map(r => (
                      <button
                        key={r}
                        onClick={() => setRules(s => ({ ...s, requireApprovalBelow: r }))}
                        className={`flex-1 py-1.5 text-xs font-medium rounded-lg border transition-all ${
                          rules.requireApprovalBelow === r
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border hover:bg-muted"
                        }`}
                      >
                        {r}★
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Notification rules */}
              <div className="space-y-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Notification Rules</p>
                <div className="flex items-start gap-3">
                  <Toggle
                    value={rules.notifyOnNegative}
                    onChange={() => setRules(r => ({ ...r, notifyOnNegative: !r.notifyOnNegative }))}
                  />
                  <div>
                    <p className="text-sm font-medium">Alert on negative reviews (1-2★)</p>
                    <p className="text-xs text-muted-foreground">Send notification when a low-rated review comes in</p>
                  </div>
                </div>
                <div>
                  <p className="text-sm font-medium mb-1">Post delay after approval</p>
                  <div className="grid grid-cols-4 gap-2">
                    {[["0", "Now"], ["30", "30m"], ["60", "1h"], ["240", "4h"]].map(([v, label]) => (
                      <button
                        key={v}
                        onClick={() => setRules(r => ({ ...r, delayMinutes: v }))}
                        className={`py-1.5 text-xs font-medium rounded-lg border transition-all ${
                          rules.delayMinutes === v
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border hover:bg-muted"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="flex justify-end px-5 pb-5">
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 disabled:opacity-60 transition"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                {saving ? "Saving…" : "Save Rules"}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Approval Queue ───────────────────────────────────────────────────────────

function QueueCard({
  review,
  onApprove,
  onReject,
  onEdit,
  onRegenerate,
  approving,
  regenerating,
  localDraft,
}: {
  review: Review;
  onApprove: (review: Review, overrideDraft?: string) => void;
  onReject: (id: string) => void;
  onEdit: (review: Review, localDraft?: string) => void;
  onRegenerate: (review: Review) => void;
  approving: boolean;
  regenerating: boolean;
  localDraft?: string;
}) {
  const aiReply = review.aiReplies[0];
  const [expanded, setExpanded] = useState(false);
  const displayText = localDraft ?? aiReply.generatedReply;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -20, scale: 0.96 }}
      className="bg-card border border-border rounded-2xl overflow-hidden"
    >
      {/* Review section */}
      <div className="p-4 border-b border-border/60">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-400 to-violet-500 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
            {review.reviewerName?.charAt(0)?.toUpperCase() ?? "?"}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-semibold text-sm text-foreground">{review.reviewerName}</p>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground font-medium">{CHANNEL_LABEL[review.channel]}</span>
              <StarRating rating={review.rating} size="sm" />
              <SentimentBadge sentiment={review.sentiment?.toLowerCase() as any} />
              <span className="text-xs text-muted-foreground ml-auto">{formatRelativeTime(review.publishedAt)}</span>
            </div>
            <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed line-clamp-2">
              {review.text || <span className="italic">No review text</span>}
            </p>
          </div>
        </div>
      </div>

      {/* AI Reply section */}
      <div className="p-4">
        <div className="flex items-center gap-2 mb-2">
          <Sparkles className="w-3.5 h-3.5 text-violet-500" />
          <span className="text-xs font-semibold text-violet-600 dark:text-violet-400">
            AI Generated Reply{localDraft ? " (Regenerated)" : ""}
          </span>
          <span className="text-[10px] text-muted-foreground ml-auto flex items-center gap-1">
            <Clock className="w-3 h-3" /> {formatRelativeTime(aiReply.createdAt)}
          </span>
        </div>

        <div className="bg-violet-50 dark:bg-violet-900/10 border border-violet-200 dark:border-violet-800 rounded-xl p-3 mb-4">
          <p className={`text-xs text-foreground/90 leading-relaxed ${!expanded ? "line-clamp-3" : ""}`}>
            {displayText}
          </p>
          {displayText.length > 200 && (
            <button
              onClick={() => setExpanded(e => !e)}
              className="text-[10px] text-violet-500 hover:text-violet-600 font-medium mt-1.5 flex items-center gap-1"
            >
              {expanded ? <><ChevronUp className="w-3 h-3" /> Show less</> : <><ChevronDown className="w-3 h-3" /> Read more</>}
            </button>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => onApprove(review, localDraft)}
            disabled={approving}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold transition disabled:opacity-60 min-w-[120px]"
          >
            {approving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            Approve & Post
          </button>
          <button
            onClick={() => onRegenerate(review)}
            disabled={regenerating}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-violet-200 dark:border-violet-700 text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-900/20 text-sm font-medium transition disabled:opacity-60"
            title="Generate a new AI reply"
          >
            <RefreshCw className={`w-4 h-4 ${regenerating ? "animate-spin" : ""}`} />
            {regenerating ? "Generating…" : "Regenerate"}
          </button>
          <button
            onClick={() => onEdit(review, localDraft)}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-border hover:bg-muted text-sm font-medium transition"
          >
            <Edit3 className="w-4 h-4" /> Edit
          </button>
          <button
            onClick={() => onReject(review.id)}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-red-200 dark:border-red-800 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 text-sm font-medium transition"
          >
            <XCircle className="w-4 h-4" /> Reject
          </button>
        </div>
      </div>
    </motion.div>
  );
}

// ─── Edit Modal ───────────────────────────────────────────────────────────────

function EditModal({
  review,
  onClose,
  onSave,
  saving,
  initialText,
}: {
  review: Review | null;
  onClose: () => void;
  onSave: (review: Review, text: string) => void;
  saving: boolean;
  initialText?: string;
}) {
  const [text, setText] = useState(initialText ?? review?.aiReplies[0]?.generatedReply ?? "");
  if (!review) return null;
  return (
    <>
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
      >
        <div className="bg-card rounded-2xl border border-border shadow-2xl w-full max-w-lg">
          <div className="flex items-center justify-between p-5 border-b border-border">
            <div>
              <p className="font-semibold text-foreground">Edit AI Reply</p>
              <p className="text-xs text-muted-foreground mt-0.5">Replying to {review.reviewerName}</p>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted transition">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5">
            <div className="bg-muted/30 rounded-xl p-3 mb-4">
              <p className="text-xs text-muted-foreground line-clamp-2">{review.text || "No review text"}</p>
            </div>
            <textarea
              value={text}
              onChange={e => setText(e.target.value)}
              rows={7}
              className="w-full px-3 py-2.5 text-sm rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-none"
            />
          </div>
          <div className="flex gap-2 p-5 pt-0">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-border text-sm font-medium hover:bg-muted transition">
              Cancel
            </button>
            <button
              onClick={() => onSave(review, text)}
              disabled={saving || !text.trim()}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-sm font-semibold transition hover:opacity-90 disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {saving ? "Posting…" : "Save & Post"}
            </button>
          </div>
        </div>
      </motion.div>
    </>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AutomationPage() {
  const qc = useQueryClient();
  const [ratingFilter, setRatingFilter]   = useState<number | "all">("all");
  const [rejectedIds, setRejectedIds]     = useState<Set<string>>(new Set());
  const [approvingId, setApprovingId]     = useState<string | null>(null);
  const [editingReview, setEditingReview] = useState<Review | null>(null);
  const [editInitialText, setEditInitialText] = useState<string | undefined>(undefined);
  const [editSaving, setEditSaving]       = useState(false);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [localDrafts, setLocalDrafts]     = useState<Map<string, string>>(new Map());

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["automation-pending-ai-replies"],
    queryFn: () =>
      automationApi.getPendingAiReplies().then(r => r.data.data.map((item: any) => ({
        id: item.id,
        channel: item.channel,
        reviewerName: item.reviewerName,
        rating: item.rating,
        text: item.text,
        sentiment: item.sentiment,
        publishedAt: item.publishedAt,
        aiReplies: [item.aiReply],
      })) as Review[]),
    staleTime: 30_000,
  });

  const allReviews: Review[] = data ?? [];
  const queue = allReviews.filter(r => !rejectedIds.has(r.id) && (ratingFilter === "all" || r.rating === ratingFilter));

  const invalidateQueue = () => {
    qc.invalidateQueries({ queryKey: ["automation-pending-ai-replies"] });
    qc.invalidateQueries({ queryKey: ["reviews"] });
    qc.invalidateQueries({ queryKey: ["booking-reviews"] });
    qc.invalidateQueries({ queryKey: ["expedia-reviews"] });
  };

  const handleApprove = useCallback(async (review: Review, overrideDraft?: string) => {
    const aiText = overrideDraft ?? review.aiReplies[0]?.generatedReply;
    if (!aiText) return;
    setApprovingId(review.id);
    try {
      await postReplyFor(review.channel, review.id, aiText);
      if (review.aiReplies[0]?.id) {
        await aiApi.markUsed(review.aiReplies[0].id).catch(() => {});
      }
      toast.success(`Reply posted for ${review.reviewerName}`);
      setRejectedIds(s => new Set([...s, review.id]));
      setLocalDrafts(m => { const n = new Map(m); n.delete(review.id); return n; });
      invalidateQueue();
    } catch {
      toast.error("Failed to post reply");
    } finally {
      setApprovingId(null);
    }
  }, [qc]);

  const handleRegenerate = useCallback(async (review: Review) => {
    setRegeneratingId(review.id);
    try {
      const res = await aiApi.generateReply({
        reviewText:   review.text,
        rating:       review.rating,
        reviewerName: review.reviewerName,
        tone:         "professional",
        reviewId:     review.id,
        channel:      review.channel,
      });
      const newReply = res.data.data.reply as string;
      setLocalDrafts(m => new Map(m).set(review.id, newReply));
      const src = res.data.data.source === "nvidia_nim" ? "NVIDIA NIM" : res.data.data.source === "openai" ? "OpenAI" : "template";
      toast.success(`New AI reply generated via ${src}`);
    } catch {
      toast.error("AI generation failed — check AI settings");
    } finally {
      setRegeneratingId(null);
    }
  }, []);

  const handleReject = useCallback((id: string) => {
    setRejectedIds(s => new Set([...s, id]));
    setLocalDrafts(m => { const n = new Map(m); n.delete(id); return n; });
    toast.info("Reply rejected — review moved back to manual queue");
  }, []);

  const handleEditSave = useCallback(async (review: Review, text: string) => {
    setEditSaving(true);
    try {
      await postReplyFor(review.channel, review.id, text);
      toast.success("Reply posted!");
      setRejectedIds(s => new Set([...s, review.id]));
      setEditingReview(null);
      invalidateQueue();
    } catch {
      toast.error("Failed to post reply");
    } finally {
      setEditSaving(false);
    }
  }, [qc]);

  const statCards = [
    { label: "Pending Approval", value: queue.length, icon: Clock,         color: "text-amber-500", bg: "bg-amber-50 dark:bg-amber-900/20" },
    { label: "Total AI Drafts",  value: allReviews.length, icon: Sparkles, color: "text-violet-500", bg: "bg-violet-50 dark:bg-violet-900/20" },
    { label: "Rejected",         value: rejectedIds.size, icon: XCircle,   color: "text-red-500",   bg: "bg-red-50 dark:bg-red-900/20" },
    { label: "AI + Auto",        value: "Active", icon: Zap,              color: "text-green-500", bg: "bg-green-50 dark:bg-green-900/20" },
  ];

  return (
    <div className="space-y-6 animate-fade-in">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Bot className="w-6 h-6 text-violet-500" /> Automation
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">Review AI-generated reply drafts — approve, edit, or reject before posting</p>
        </div>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-border text-sm font-medium hover:bg-muted transition disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map(({ label, value, icon: Icon, color, bg }) => (
          <div key={label} className="bg-card border border-border rounded-2xl p-4">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center mb-3 ${bg}`}>
              <Icon className={`w-4 h-4 ${color}`} />
            </div>
            <p className="text-xl font-bold text-foreground">{value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      {/* Rules panel */}
      <RulesPanel />

      {/* Queue header + filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">Approval Queue</h3>
          {queue.length > 0 && (
            <span className="px-2 py-0.5 text-xs font-bold bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 rounded-full">
              {queue.length} pending
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">Filter:</span>
          <div className="flex gap-1">
            {(["all", 5, 4, 3, 2, 1] as const).map(r => (
              <button
                key={r}
                onClick={() => setRatingFilter(r)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-all ${
                  ratingFilter === r ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted text-muted-foreground"
                }`}
              >
                {r === "all" ? "All" : `${r}★`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Queue */}
      {isLoading ? (
        <div className="grid sm:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-64 rounded-2xl bg-muted/30 animate-pulse" />
          ))}
        </div>
      ) : queue.length === 0 ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex flex-col items-center justify-center py-20 gap-4 text-center"
        >
          <div className="w-20 h-20 rounded-2xl bg-muted flex items-center justify-center">
            <CheckCircle2 className="w-9 h-9 text-emerald-500" />
          </div>
          <div>
            <p className="font-semibold text-foreground text-lg">Queue is clear!</p>
            <p className="text-sm text-muted-foreground mt-1 max-w-sm">
              {allReviews.length === 0
                ? "No AI drafts yet. Enable Auto-Generate Replies in Settings → AI Configuration to start generating drafts automatically when reviews sync."
                : `All ${allReviews.length} AI draft${allReviews.length !== 1 ? "s" : ""} have been processed.`}
            </p>
          </div>
          {allReviews.length === 0 && (
            <a href="/settings" className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition">
              Go to Settings
            </a>
          )}
        </motion.div>
      ) : (
        <AnimatePresence mode="popLayout">
          <div className="grid sm:grid-cols-2 gap-4">
            {queue.map(review => (
              <QueueCard
                key={review.id}
                review={review}
                onApprove={handleApprove}
                onReject={handleReject}
                onEdit={(r, draft) => { setEditingReview(r); setEditInitialText(draft); }}
                onRegenerate={handleRegenerate}
                approving={approvingId === review.id}
                regenerating={regeneratingId === review.id}
                localDraft={localDrafts.get(review.id)}
              />
            ))}
          </div>
        </AnimatePresence>
      )}

      {/* Edit modal */}
      <AnimatePresence>
        {editingReview && (
          <EditModal
            review={editingReview}
            onClose={() => { setEditingReview(null); setEditInitialText(undefined); }}
            onSave={handleEditSave}
            saving={editSaving}
            initialText={editInitialText}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
