// Shared "last N days / calendar period" range picker used by every
// dashboard that offers a time-frame selector (Super Admin + tenant),
// so the set of options and their date math never drifts between them.
export const RANGE_KEYS = ["7d", "15d", "thisMonth", "lastMonth", "thisYear", "lastYear", "all"] as const;
export type RangeKey = typeof RANGE_KEYS[number];

export const RANGE_LABELS: Record<RangeKey, string> = {
  "7d":        "Last 7 Days",
  "15d":       "Last 15 Days",
  thisMonth:   "This Month",
  lastMonth:   "Last Month",
  thisYear:    "This Year",
  lastYear:    "Last Year",
  all:         "All Time",
};

export function isRangeKey(value: unknown): value is RangeKey {
  return typeof value === "string" && (RANGE_KEYS as readonly string[]).includes(value);
}

// [start, end) window for a given range key, anchored to "now".
export function resolveRange(key: RangeKey, now: Date = new Date()): { start: Date; end: Date } {
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (key) {
    case "7d":
      return { start: new Date(dayStart.getTime() - 6 * 24 * 60 * 60 * 1000), end: now };
    case "15d":
      return { start: new Date(dayStart.getTime() - 14 * 24 * 60 * 60 * 1000), end: now };
    case "thisMonth":
      return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: now };
    case "lastMonth":
      return { start: new Date(now.getFullYear(), now.getMonth() - 1, 1), end: new Date(now.getFullYear(), now.getMonth(), 1) };
    case "thisYear":
      return { start: new Date(now.getFullYear(), 0, 1), end: now };
    case "lastYear":
      return { start: new Date(now.getFullYear() - 1, 0, 1), end: new Date(now.getFullYear(), 0, 1) };
    case "all":
      return { start: new Date(0), end: now };
  }
}
