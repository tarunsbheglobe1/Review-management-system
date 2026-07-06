"use client";

import { Loader2 } from "lucide-react";
import type { BookingSyncLog } from "@/lib/useBookingSync";

export function BookingSyncProgress({ progress }: { progress: BookingSyncLog | null }) {
  if (!progress || progress.status !== "IN_PROGRESS") {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-900/20 text-xs text-blue-700 dark:text-blue-300">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        Sync queued — waiting to start…
      </div>
    );
  }

  const elapsedSec = Math.max(0, Math.round((Date.now() - new Date(progress.startedAt).getTime()) / 1000));

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-900/20 text-xs text-blue-700 dark:text-blue-300">
      <span className="inline-flex items-center gap-1.5 font-medium">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Syncing…
      </span>
      <span>Page {progress.pagesFetched}</span>
      <span>{progress.reviewsFetched} reviews fetched</span>
      <span>{progress.newReviews} new</span>
      <span>{progress.updatedReviews} updated</span>
      {progress.failedReviews > 0 && <span className="text-amber-600 dark:text-amber-400">{progress.failedReviews} failed</span>}
      <span>{elapsedSec}s elapsed</span>
    </div>
  );
}
