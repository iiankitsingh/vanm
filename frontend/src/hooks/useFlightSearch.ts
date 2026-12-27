import { useState, useEffect, useCallback, useMemo } from "react";
import type { FlightOffer, FlightSearchParams } from "../types/amadeus";
import { searchFlights } from "../api";

const EMPTY_OFFERS: FlightOffer[] = [];
interface FlightRequest {
  params: FlightSearchParams | null;
  revision: number;
}
interface FlightResponse {
  request: FlightRequest;
  offers: FlightOffer[];
  error: string | null;
}

export function useFlightSearch(params: FlightSearchParams | null) {
  const [revision, setRevision] = useState(0);
  const request = useMemo(() => ({ params, revision }), [params, revision]);
  const [response, setResponse] = useState<FlightResponse | null>(null);

  useEffect(() => {
    if (!request.params) return;
    const controller = new AbortController();
    searchFlights(request.params, controller.signal).then(offers => {
      if (!controller.signal.aborted) setResponse({ request, offers, error: null });
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) {
        setResponse({ request, offers: EMPTY_OFFERS,
          error: err instanceof Error ? err.message : "Failed to load flight offers" });
      }
    });
    return () => controller.abort();
  }, [request]);

  const refetch = useCallback(() => setRevision(value => value + 1), []);
  if (!params) return { offers: EMPTY_OFFERS, loading: false, error: null, refetch };
  if (response?.request !== request) return { offers: EMPTY_OFFERS, loading: true, error: null, refetch };
  return { offers: response.offers, loading: false, error: response.error, refetch };
}
