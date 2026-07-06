const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "is", "was", "were", "are", "be", "been",
  "to", "of", "in", "on", "at", "for", "with", "it", "this", "that", "very",
  "we", "our", "us", "i", "my", "me", "you", "your", "they", "their", "as",
  "had", "have", "has", "not", "no", "so", "there", "here", "which", "did",
  "room", "rooms", "hotel", "stay", "staff", "would", "could", "just", "also",
]);

// Shared with UnifiedReviewAnalytics.ts so Google's stored `keywords` and
// Booking.com's free-text positive/negative fields tokenize identically —
// otherwise the same word could show up as two different "keywords" when
// combined across channels (e.g. trailing punctuation differences).
export function tokenize(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOPWORDS.has(w));
}

export function extractTopKeywords(texts: (string | null | undefined)[], limit = 10): { keyword: string; count: number }[] {
  const freq = new Map<string, number>();

  for (const text of texts) {
    for (const word of tokenize(text)) {
      freq.set(word, (freq.get(word) ?? 0) + 1);
    }
  }

  return Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([keyword, count]) => ({ keyword, count }));
}
