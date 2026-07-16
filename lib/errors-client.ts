// Extract a user-facing message from a thrown error. ConvexError carries its
// payload on `.data`; appError() puts the message there.
export function errMessage(
  err: unknown,
  fallback = "Something went wrong",
): string {
  if (err && typeof err === "object" && "data" in err) {
    const data = (err as { data?: unknown }).data;
    if (data && typeof data === "object" && "message" in data) {
      return String((data as { message: unknown }).message);
    }
    if (typeof data === "string") return data;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}
