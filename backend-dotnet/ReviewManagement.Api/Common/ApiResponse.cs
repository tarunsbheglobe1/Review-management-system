namespace ReviewManagement.Api.Common;

// Mirrors the Node app's ad-hoc {success,data,message?,error?} envelope —
// frontend-static's js/core/api.js expects this exact shape on every call.
public class ApiResponse<T>
{
    public bool Success { get; set; }
    public T? Data { get; set; }
    public string? Message { get; set; }
    public string? Error { get; set; }

    public static ApiResponse<T> Ok(T data, string? message = null) =>
        new() { Success = true, Data = data, Message = message };

    public static ApiResponse<T> Fail(string error, string? message = null) =>
        new() { Success = false, Error = error, Message = message };
}

public class ApiResponse
{
    public static ApiResponse<object?> Ok(string? message = null) =>
        new() { Success = true, Message = message };

    public static ApiResponse<object?> Fail(string error, string? message = null) =>
        ApiResponse<object?>.Fail(error, message);
}

public record PageMeta(int Page, int Limit, int Total, int Pages);

// admin.ts's list endpoints reply {success,data,meta:{page,limit,total,pages}} —
// a different shape from the rest of the app's {success,data:{...,page,total,totalPages}}
// inline pattern. Preserved as its own type rather than folding into ApiResponse<T>.
public class PagedApiResponse<T>
{
    public bool Success { get; set; } = true;
    public T? Data { get; set; }
    public PageMeta? Meta { get; set; }

    public static PagedApiResponse<T> Ok(T data, PageMeta meta) => new() { Data = data, Meta = meta };
}
