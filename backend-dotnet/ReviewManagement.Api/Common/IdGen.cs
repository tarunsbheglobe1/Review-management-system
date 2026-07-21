namespace ReviewManagement.Api.Common;

public static class IdGen
{
    // Existing rows use Prisma cuid() strings in NVarChar(36) columns — the
    // column is just a string, so new rows can use any string scheme.
    public static string NewId() => Guid.NewGuid().ToString();
}
