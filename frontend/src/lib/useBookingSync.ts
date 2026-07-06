import { useCallback, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { bookingComApi } from "./api";

export interface BookingSyncLog {
  id: string;
  status: "IN_PROGRESS" | "SUCCESS" | "FAILED" | "PARTIAL";
  reviewsFetched: number;
  newReviews: number;
  updatedReviews: number;
  failedReviews: number;
  pagesFetched: number;
  startedAt: string;
  completedAt: string | null;
  duration: number | null;
  errorMessage: string | null;
}

const POLL_MS = 2000;

// Manual "Sync Latest" / "Sync All" triggers now queue a background job
// instead of blocking the request until every page is fetched (a full
// history sync can be hundreds of Booking.com API calls). This hook starts
// the job, then polls /booking/sync-logs so the UI can show live progress
// instead of a single opaque "syncing…" spinner. Shared by both the
// Booking.com dashboard and reviews list pages to avoid duplicating the
// polling logic in each.
export function useBookingSync(hotelId: string | undefined, invalidateKeys: unknown[][]) {
  const qc = useQueryClient();
  const [progress, setProgress] = useState<BookingSyncLog | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const triggerTimeRef = useRef<number>(0);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const startPolling = useCallback(
    (mode: "Latest" | "All") => {
      stopPolling();
      triggerTimeRef.current = Date.now();
      setIsSyncing(true);
      setProgress(null);

      pollRef.current = setInterval(async () => {
        try {
          const res = await bookingComApi.getSyncLogs(hotelId);
          const logs: BookingSyncLog[] = res.data.data ?? [];
          // Newly-queued jobs take a moment to pick up — until we see a log
          // that actually started after the trigger, keep showing "queued".
          const relevant = logs.find((l) => new Date(l.startedAt).getTime() >= triggerTimeRef.current - 5000);
          if (!relevant) return;

          setProgress(relevant);

          if (relevant.status !== "IN_PROGRESS") {
            stopPolling();
            setIsSyncing(false);
            invalidateKeys.forEach((key) => qc.invalidateQueries({ queryKey: key }));

            if (relevant.status === "SUCCESS") {
              toast.success(
                `Sync ${mode === "All" ? "(all reviews)" : "(latest)"} complete — ${relevant.newReviews} new, ${relevant.updatedReviews} updated across ${relevant.pagesFetched} page${relevant.pagesFetched !== 1 ? "s" : ""}`,
              );
            } else if (relevant.status === "PARTIAL") {
              toast.warning(`Sync finished with ${relevant.failedReviews} failure(s) — ${relevant.newReviews} new, ${relevant.updatedReviews} updated`);
            } else {
              toast.error(relevant.errorMessage || "Booking.com sync failed");
            }
          }
        } catch {
          // Transient polling failure — keep trying until the interval is cleared.
        }
      }, POLL_MS);
    },
    [hotelId, stopPolling, qc, invalidateKeys],
  );

  const syncMutation = useMutation({
    mutationFn: (full: boolean) => bookingComApi.sync(hotelId, full),
    onSuccess: (_res, full) => {
      toast.info(full ? "Full review sync started — this can take a while for large properties." : "Sync started…");
      startPolling(full ? "All" : "Latest");
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || "Failed to start Booking.com sync"),
  });

  return {
    syncLatest: () => syncMutation.mutate(false),
    syncAll: () => syncMutation.mutate(true),
    isTriggering: syncMutation.isPending,
    isSyncing,
    progress,
  };
}
