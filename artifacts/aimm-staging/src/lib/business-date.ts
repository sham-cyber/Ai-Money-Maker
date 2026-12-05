export function formatBusinessDay(value?: string) {
  const raw = value?.trim();
  // The API may serialize its date as YYYY-MM-DD or a full ISO timestamp.
  // Append a noon time only to a date-only value, never to an ISO timestamp.
  const date = !raw
    ? new Date()
    : new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T12:00:00+05:30` : raw);
  if (!Number.isFinite(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata",
  }).format(date);
}
