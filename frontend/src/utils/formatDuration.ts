import { parseISODuration } from "./parseISODuration.ts";

/** Formats the same elapsed duration used by results ordering. */
export function formatDuration(duration: string): string {
  const minutes = parseISODuration(duration);
  if (!Number.isFinite(minutes)) return duration;

  // Display millisecond precision at most; preserve the legacy h/m labels.
  const totalMs = Math.round(minutes * 60_000);
  if (!Number.isSafeInteger(totalMs)) return duration;
  const hours = Math.floor(totalMs / 3_600_000);
  const remainingMinutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const seconds = (totalMs % 60_000) / 1000;

  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (hours > 0 || remainingMinutes > 0 || seconds === 0) parts.push(`${remainingMinutes}m`);
  if (seconds > 0) parts.push(`${seconds}s`);
  return parts.join(" ");
}
