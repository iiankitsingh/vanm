// Flight search dates are calendar dates, not UTC instants.
export function formatLocalDate(date: Date): string {
  if (Number.isNaN(date.getTime())) throw new RangeError("Invalid local date");
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  if (year < 1) return null;
  // Noon is a stable calendar anchor even when midnight crosses a DST shift.
  const result = new Date(0);
  result.setHours(12, 0, 0, 0);
  result.setFullYear(year, month - 1, day);
  return result.getFullYear() === year &&
    result.getMonth() === month - 1 && result.getDate() === day ? result : null;
}

export function localDateLabel(value: string): string {
  const date = parseLocalDate(value);
  return date ? date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }) : value;
}

export function calendarDays(departure: string, now = new Date(), count = 35): Date[] {
  const baseDate = parseLocalDate(departure);
  if (!baseDate) return [];
  const start = new Date(baseDate);
  start.setDate(start.getDate() - 7);
  const today = parseLocalDate(formatLocalDate(now));
  if (!today) return [];
  if (start < today) start.setTime(today.getTime());
  return Array.from({ length: count }, (_, i) => {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    return day;
  });
}


// Validate the same date-only contract for form, deep-link and calendar navigation.
// Same-day round trips are allowed; browser time zone never converts either date.
export function travelDateProblem(departure: string, returnDate: string | undefined,
  roundTrip: boolean, now = new Date()): string | null {
  if (!parseLocalDate(departure)) return "Choose a valid departure date.";
  if (departure < formatLocalDate(now)) return "Departure date cannot be in the past.";
  if (roundTrip) {
    if (!returnDate || !parseLocalDate(returnDate)) return "Choose a valid return date for your round trip.";
    if (returnDate < departure) return "Return date cannot be before departure.";
  }
  return null;
}
