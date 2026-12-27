import type { FilterState } from "../components/FilterPanel";

export function defaultFilters(maxPrice = 100000): FilterState {
  return {
    stops: "all",
    maxPrice,
    departureTimes: { morning: false, afternoon: false, evening: false, night: false },
    airlines: [],
  };
}
