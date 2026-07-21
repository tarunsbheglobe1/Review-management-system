using System.Security.Cryptography;
using System.Text;

namespace ReviewManagement.Api.Services;

// Byte-for-byte port of backend/src/utils/encryption.ts's AES-256-GCM scheme:
// key = SHA-256(ENCRYPTION_KEY), 12-byte IV, payload = "iv.tag.ciphertext"
// (each base64) — so ciphertext produced by either implementation can be
// decrypted by the other if the DB is ever shared.
public class EncryptionService
{
    private const int IvLength = 12;
    private readonly byte[] _key;

    public EncryptionService(IConfiguration config)
    {
        var secret = config["Encryption:Key"]
            ?? throw new InvalidOperationException("Encryption:Key is not configured — cannot encrypt/decrypt stored credentials.");
        _key = SHA256.HashData(Encoding.UTF8.GetBytes(secret));
    }

    public string Encrypt(string plainText)
    {
        var iv = RandomNumberGenerator.GetBytes(IvLength);
        var plainBytes = Encoding.UTF8.GetBytes(plainText);
        var cipherBytes = new byte[plainBytes.Length];
        var tag = new byte[16];

        using var aesGcm = new AesGcm(_key, tag.Length);
        aesGcm.Encrypt(iv, plainBytes, cipherBytes, tag);

        return string.Join(".", Convert.ToBase64String(iv), Convert.ToBase64String(tag), Convert.ToBase64String(cipherBytes));
    }

    public string Decrypt(string payload)
    {
        var parts = payload.Split('.');
        if (parts.Length != 3) throw new InvalidOperationException("Malformed encrypted payload.");

        var iv = Convert.FromBase64String(parts[0]);
        var tag = Convert.FromBase64String(parts[1]);
        var cipherBytes = Convert.FromBase64String(parts[2]);
        var plainBytes = new byte[cipherBytes.Length];

        using var aesGcm = new AesGcm(_key, tag.Length);
        aesGcm.Decrypt(iv, cipherBytes, tag, plainBytes);

        return Encoding.UTF8.GetString(plainBytes);
    }

    public string EncryptCredentials(string username, string password) =>
        Encrypt(System.Text.Json.JsonSerializer.Serialize(new { username, password }));

    public static string MaskUsername(string? username)
    {
        if (string.IsNullOrEmpty(username)) return "";
        if (username.Length <= 2) return new string('*', username.Length);
        return username[..2] + new string('*', Math.Max(username.Length - 2, 3));
    }
}
