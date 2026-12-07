/**
 * Returns the ISO-8601 timestamp for the start (00:00:00.000) of today's local date.
 */
export function getStartOfTodayIso(now = new Date()): string {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
}
