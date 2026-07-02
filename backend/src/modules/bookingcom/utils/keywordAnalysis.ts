const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "is", "was", "were", "are", "be", "been",
  "to", "of", "in", "on", "at", "for", "with", "it", "this", "that", "very",
  "we", "our", "us", "i", "my", "me", "you", "your", "they", "their", "as",
  "had", "have", "has", "not", "no", "so", "there", "here", "which", "did",
  "room", "rooms", "hotel", "stay", "staff", "would", "could", "just", "also",
]);

export function extractTopKeywords(texts: (string | null | undefined)[], limit = 10): { keyword: string; count: number }[] {
  const freq = new Map<string, number>();

  for (const text of texts) {
    if (!text) continue;
    const words = text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3 && !STOPWORDS.has(w));

    for (const word of words) {
      freq.set(word, (freq.get(word) ?? 0) + 1);
    }
  }

  return Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([keyword, count]) => ({ keyword, count }));
}
