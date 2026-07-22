using System.Text.RegularExpressions;

namespace ReviewManagement.Api.Services.BookingCom;

public static class BookingKeywordAnalysis
{
    private static readonly HashSet<string> Stopwords = new()
    {
        "the", "a", "an", "and", "or", "but", "is", "was", "were", "are", "be", "been",
        "to", "of", "in", "on", "at", "for", "with", "it", "this", "that", "very",
        "we", "our", "us", "i", "my", "me", "you", "your", "they", "their", "as",
        "had", "have", "has", "not", "no", "so", "there", "here", "which", "did",
        "room", "rooms", "hotel", "stay", "staff", "would", "could", "just", "also",
    };

    public static List<string> Tokenize(string? text)
    {
        if (string.IsNullOrEmpty(text)) return new List<string>();
        var cleaned = Regex.Replace(text.ToLowerInvariant(), "[^a-z0-9\\s]", " ");
        return Regex.Split(cleaned, "\\s+").Where(w => w.Length > 3 && !Stopwords.Contains(w)).ToList();
    }

    public static List<(string Keyword, int Count)> ExtractTopKeywords(IEnumerable<string?> texts, int limit = 10)
    {
        var freq = new Dictionary<string, int>();
        foreach (var text in texts)
            foreach (var word in Tokenize(text))
                freq[word] = freq.GetValueOrDefault(word) + 1;

        return freq.OrderByDescending(kv => kv.Value).Take(limit).Select(kv => (kv.Key, kv.Value)).ToList();
    }
}
