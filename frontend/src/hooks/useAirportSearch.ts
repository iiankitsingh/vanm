import { useState, useEffect, useMemo } from "react";
import type { AmadeusLocation } from "../types/amadeus";
import { searchAirports } from "../api";

interface AirportResponse {
  request: { keyword: string };
  results: AmadeusLocation[];
  error: string | null;
}

export function useAirportSearch(query: string) {
  const keyword = query.trim();
  // A distinct request identity also handles A → B → A without showing
  // an earlier result while the latest request is still pending.
  const request = useMemo(() => ({ keyword }), [keyword]);
  const [response, setResponse] = useState<AirportResponse | null>(null);

  useEffect(() => {
    if (request.keyword.length < 2) return;
    const controller = new AbortController();
    const handler = setTimeout(async () => {
      try {
        const results = await searchAirports(request.keyword, controller.signal);
        if (!controller.signal.aborted) {
          setResponse({ request, results, error: null });
        }
      } catch (err: unknown) {
        if (!controller.signal.aborted) {
          setResponse({
            request,
            results: [],
            error: err instanceof Error ? err.message : "Failed to load airports"
          });
        }
      }
    }, 300);
    return () => {
      clearTimeout(handler);
      controller.abort();
    };
  }, [request]);

  if (keyword.length < 2) return { results: [], loading: false, error: null };
  if (response?.request !== request) return { results: [], loading: true, error: null };
  return { results: response.results, loading: false, error: response.error };
}
