/**
 * Parses an elapsed ISO 8601 duration into total minutes. Calendar years and
 * months are deliberately unsupported; flight durations have fixed day/time
 * units. Invalid or unsupported input sorts after every known duration.
 */
export function parseISODuration(duration: string): number {
  const matches = duration.match(/^P(?:(\d+(?:[.,]\d+)?)D)?(?:T(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)S)?)?$/);
  if (!matches || matches[0] !== duration) return Infinity;

  const parts = matches.slice(1);
  if (!parts.some(Boolean) || (duration.includes("T") && !parts.slice(1).some(Boolean))) {
    return Infinity;
  }

  // ISO 8601 permits a fractional part only on the lowest specified unit.
  const fraction = parts.findIndex((part) => part?.includes(".") || part?.includes(","));
  if (fraction !== -1 && parts.slice(fraction + 1).some(Boolean)) return Infinity;

  const [days, hours, minutes, seconds] = parts.map((part) =>
    part ? Number(part.replace(",", ".")) : 0
  );
  const elapsed = days * 1440 + hours * 60 + minutes + seconds / 60;
  return Number.isFinite(elapsed) ? elapsed : Infinity;
}

export function tripDurationMinutes(itineraries: readonly { duration: string }[]): number {
  if (itineraries.length === 0) return Infinity;
  return itineraries.reduce((total, itinerary) => total + parseISODuration(itinerary.duration), 0);
}

export function compareTripDurations(
  a: readonly { duration: string }[],
  b: readonly { duration: string }[]
): number {
  const left = tripDurationMinutes(a);
  const right = tripDurationMinutes(b);
  // Two unknown durations are tied, rather than producing Infinity - Infinity.
  return left === right ? 0 : left - right;
}
