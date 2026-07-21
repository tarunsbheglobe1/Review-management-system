namespace ReviewManagement.Api.Services;

// Phase 1: template-only port of AiService.ts's fallback path (no OpenAI/NVIDIA
// NIM key is configured — backend/.env's OPENAI_API_KEY is a placeholder — so
// the Node app's real behavior today already always falls through to this
// exact template table).
public static class AiTemplateService
{
    public record GenerateResult(string Reply, string Model, string Source);

    public static GenerateResult GenerateReply(string tone, int rating, string businessName)
    {
        var reply = Template(tone)(rating, businessName);
        return new GenerateResult(reply, "template", "template");
    }

    private static Func<int, string, string> Template(string tone) => tone switch
    {
        "friendly" => Friendly,
        "luxury" => Luxury,
        "hospitality" => Hospitality,
        "empathetic" => Empathetic,
        "formal" => Formal,
        _ => Professional,
    };

    private static string Professional(int rating, string b) => rating >= 4
        ? $"Dear Guest,\n\nThank you sincerely for your wonderful review of {b}. We are truly delighted that your experience exceeded your expectations. Your kind words will be shared with our entire team.\n\nWe look forward to welcoming you back very soon.\n\nWarm regards,\nManagement, {b}"
        : $"Dear Guest,\n\nThank you for sharing your feedback. We sincerely apologize that your experience at {b} did not meet our high standards. We have immediately addressed your concerns with our team.\n\nWe would appreciate the opportunity to make this right — please contact our Guest Relations team.\n\nSincerely,\nManagement, {b}";

    private static string Friendly(int rating, string b) => rating >= 4
        ? $"Dear Guest,\n\nThank you so much for this amazing review! We're thrilled you had such a fantastic experience at {b}! We'll share your kind words with the whole team!\n\nCan't wait to see you again!\n\nWith love, The {b} Family"
        : $"Dear Guest,\n\nWe're really sorry your stay didn't go as it should have. Thank you for letting us know — we've already talked with our team and are making changes right away.\n\nWould you give us another chance? We'd love to make it up to you!";

    private static string Luxury(int rating, string b) => rating >= 4
        ? $"Dear Guest,\n\nIt is with the deepest gratitude that we acknowledge your gracious review of {b}. Your discerning recognition of our unwavering commitment to luxury hospitality is the highest honour we could receive.\n\nWe look forward with great anticipation to welcoming you once more.\n\nWith the warmest regards,\n{b}"
        : $"Dear Guest,\n\nWe are profoundly sorry that your visit to {b} did not reflect the extraordinary standards of excellence that define our legacy. We respectfully request the privilege of speaking with you personally to restore your faith in our service.\n\nWith sincere apologies,\n{b}";

    private static string Hospitality(int rating, string b) => rating >= 4
        ? $"Dear Guest,\n\nThank you from the bottom of our hearts for your lovely review! At {b}, creating memorable experiences is our greatest passion. Knowing we achieved this for you brings immense joy to our entire team.\n\nWe are looking forward to your next visit!\n\nWith warm hospitality,\nThe Team at {b}"
        : $"Dear Guest,\n\nThank you for your honest feedback. In hospitality, every guest experience is personal and your comfort is our greatest responsibility. We are sorry we fell short and have taken immediate steps to address your concerns.\n\nWith sincere regards,\nThe Team at {b}";

    private static string Empathetic(int rating, string b) => rating >= 4
        ? $"Dear Guest,\n\nThank you for sharing your experience. Reading your review genuinely moved our team at {b}. We pour our hearts into every guest's stay, and knowing we succeeded for you is incredibly rewarding.\n\nWith heartfelt gratitude,\n{b}"
        : $"Dear Guest,\n\nThank you sincerely for taking the time to share your experience. We understand how disappointing it must have been, and your feelings are completely valid. We have listened carefully and are taking concrete steps to address every point.\n\nWith understanding and care,\n{b}";

    private static string Formal(int rating, string b) => rating >= 4
        ? $"Dear Guest,\n\nWe acknowledge receipt of your review and wish to extend our sincere gratitude for your positive assessment of {b}. Your feedback has been communicated to the relevant departments.\n\nYours faithfully,\nGuest Relations Department\n{b}"
        : $"Dear Guest,\n\nWe acknowledge receipt of your review and formally address the concerns raised regarding {b}. We sincerely regret the inconvenience caused and confirm the matters are being investigated with appropriate urgency.\n\nYours sincerely,\nGuest Relations Department\n{b}";
}
