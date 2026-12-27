import { useEffect, useState, useMemo } from "react";
import { useFlightSearch } from "../hooks/useFlightSearch";
import { FilterPanel } from "../components/FilterPanel";
import { defaultFilters } from "../utils/defaultFilters";
import type { FilterState } from "../components/FilterPanel";
import { SortBar } from "../components/SortBar";
import type { SortOption } from "../components/SortBar";
import { FlightCard } from "../components/FlightCard";
import { PriceCalendar } from "../components/PriceCalendar";
import { SearchForm } from "../components/SearchForm";
import type { FlightSearchParams } from "../types/amadeus";
import { compareTripDurations, tripDurationMinutes } from "../utils/parseISODuration";
import { getDepartureHour } from "../utils/getDepartureHour";
import { compareDemoPrices, demoInrAmount, DEMO_EUR_TO_INR } from "../utils/formatPrice";
import { localDateLabel, travelDateProblem } from "../utils/localDate";
import { ArrowLeft, SlidersHorizontal, AlertCircle, RefreshCw } from "lucide-react";

interface ResultsProps {
  search: string;
  onNavigate: (path: string) => void;
}

export function Results({ search, onNavigate }: ResultsProps) {
  // Parse search params from URL
  const queryParams = useMemo(() => {
    const params = new URLSearchParams(search);
    const tripType = params.get("tripType") === "round-trip" ? "round-trip" : "one-way";
    return {
      origin: params.get("from") || "",
      originName: params.get("fromName") || "",
      destination: params.get("to") || "",
      destinationName: params.get("toName") || "",
      departureDate: params.get("depart") || "",
      returnDate: tripType === "round-trip" ? params.get("return") || undefined : undefined,
      adults: parseInt(params.get("adults") || "1", 10),
      travelClass: (params.get("cabin") || "ECONOMY") as FlightSearchParams["travelClass"],
      tripType: tripType as "one-way" | "round-trip"
    };
  }, [search]);

  const dateProblem = travelDateProblem(queryParams.departureDate, queryParams.returnDate,
    queryParams.tripType === "round-trip");

  // Construct structured params for the hook
  const searchParams: FlightSearchParams | null = useMemo(() => {
    if (!queryParams.origin || !queryParams.destination || dateProblem) {
      return null;
    }
    return {
      origin: queryParams.origin,
      destination: queryParams.destination,
      departureDate: queryParams.departureDate,
      returnDate: queryParams.tripType === "round-trip" ? queryParams.returnDate : undefined,
      adults: queryParams.adults,
      travelClass: queryParams.travelClass,
      nonStop: false // Get all flights to allow rich filtering
    };
  }, [queryParams, dateProblem]);

  const { offers, loading, error, refetch } = useFlightSearch(searchParams);

  // Sorting & Filtering State
  const [currentSort, setCurrentSort] = useState<SortOption>("cheapest");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>(() => defaultFilters());

  // Calculate pricing min/max dynamically from actual results
  const priceRange = useMemo(() => {
    if (offers.length === 0) return { min: 0, max: 100000 };
    const prices = offers.map((o) => demoInrAmount(o.price.total, o.price.currency))
      .filter((price): price is number => price !== undefined);
    if (prices.length === 0) return { min: 0, max: 100000 };
    return {
      min: Math.floor(Math.min(...prices)),
      max: Math.ceil(Math.max(...prices))
    };
  }, [offers]);

  // Extract unique airlines from offers
  const airlinesList = useMemo(() => {
    const set = new Set<string>();
    offers.forEach((o) => {
      if (o.validatingAirlineCodes && o.validatingAirlineCodes[0]) {
        set.add(o.validatingAirlineCodes[0]);
      }
    });
    return Array.from(set);
  }, [offers]);

  // Sync initial maxPrice filter when offers finish loading
  useEffect(() => {
    if (offers.length > 0) {
      setFilters((prev) => ({
        ...prev,
        maxPrice: priceRange.max
      }));
    }
  }, [offers, priceRange]);

  // Toast notifications for mock booking
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const triggerToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  // Callback to update URL departure date when PriceCalendar is clicked
  const handleSelectDate = (newDate: string) => {
    if (travelDateProblem(newDate, queryParams.returnDate, queryParams.tripType === "round-trip")) return;
    const params = new URLSearchParams(search);
    params.set("depart", newDate);
    onNavigate(`/results?${params.toString()}`);
  };

  // Callback for header form edit
  const handleFormChange = (params: FlightSearchParams & { originName: string; destinationName: string }) => {
    const query = new URLSearchParams({
      from: params.origin,
      to: params.destination,
      fromName: params.originName,
      toName: params.destinationName,
      depart: params.departureDate,
      return: params.returnDate || "",
      adults: params.adults.toString(),
      cabin: params.travelClass,
      tripType: params.returnDate ? "round-trip" : "one-way"
    });
    onNavigate(`/results?${query.toString()}`);
  };

  // Filter and Sort flight offers
  const processedOffers = useMemo(() => {
    let filtered = [...offers];

    // A. Apply Filter: Stops
    if (filters.stops === "non-stop") {
      filtered = filtered.filter((offer) => {
        const outboundStops = offer.itineraries[0].segments.length - 1;
        const returnStops = offer.itineraries[1] ? offer.itineraries[1].segments.length - 1 : 0;
        return outboundStops === 0 && returnStops === 0;
      });
    } else if (filters.stops === "1-stop") {
      filtered = filtered.filter((offer) => {
        const outboundStops = offer.itineraries[0].segments.length - 1;
        const returnStops = offer.itineraries[1] ? offer.itineraries[1].segments.length - 1 : 0;
        return outboundStops <= 1 && returnStops <= 1;
      });
    }

    // B. Apply Filter: Max Price
    filtered = filtered.filter((offer) => {
      const priceVal = demoInrAmount(offer.price.total, offer.price.currency);
      // Noncomparable prices stay visible, labeled in their own currency or unavailable.
      return priceVal === undefined || priceVal <= filters.maxPrice;
    });

    // C. Apply Filter: Departure Times
    const isAnyTimeChecked = Object.values(filters.departureTimes).some(Boolean);
    if (isAnyTimeChecked) {
      filtered = filtered.filter((offer) => {
        const firstSegment = offer.itineraries[0].segments[0];
        const hour = getDepartureHour(firstSegment.departure.at);

        if (filters.departureTimes.morning && hour >= 6 && hour < 12) return true;
        if (filters.departureTimes.afternoon && hour >= 12 && hour < 18) return true;
        if (filters.departureTimes.evening && hour >= 18 && hour < 24) return true;
        if (filters.departureTimes.night && hour >= 0 && hour < 6) return true;
        return false;
      });
    }

    // D. Apply Filter: Airlines
    if (filters.airlines.length > 0) {
      filtered = filtered.filter((offer) =>
        filters.airlines.includes(offer.validatingAirlineCodes[0])
      );
    }

    // E. Apply Sort Option
    if (currentSort === "cheapest") {
      filtered.sort((a, b) => compareDemoPrices(a.price, b.price));
    } else if (currentSort === "fastest") {
      filtered.sort((a, b) => compareTripDurations(a.itineraries, b.itineraries));
    } else if (currentSort === "best") {
      // Custom heuristic: Price in INR + Total travel duration in minutes * 10
      filtered.sort((a, b) => {
        const aPrice = demoInrAmount(a.price.total, a.price.currency);
        const bPrice = demoInrAmount(b.price.total, b.price.currency);
        if (aPrice === undefined || bPrice === undefined) {
          return compareDemoPrices(a.price, b.price);
        }

        const aDuration = tripDurationMinutes(a.itineraries);
        const bDuration = tripDurationMinutes(b.itineraries);

        const aScore = aPrice + aDuration * 10;
        const bScore = bPrice + bDuration * 10;
        return aScore === bScore ? 0 : aScore - bScore;
      });
    }

    return filtered;
  }, [offers, filters, currentSort]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-16">
      {/* 1. Results Navigation Header */}
      <div className="w-full bg-[#031d44] dark:bg-slate-900 text-white py-4 px-4 md:px-8 shadow-sm">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <button
            onClick={() => onNavigate("/")}
            className="flex items-center space-x-2 text-slate-300 hover:text-white transition-colors text-sm font-bold cursor-pointer select-none"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Search Again</span>
          </button>
          <div className="text-center">
            <h2 className="text-md md:text-lg font-black tracking-tight">
              {queryParams.originName || queryParams.origin} to {queryParams.destinationName || queryParams.destination}
            </h2>
            <p className="text-xs text-slate-300 font-semibold mt-0.5">
              {localDateLabel(queryParams.departureDate)}
              {queryParams.returnDate && ` — ${localDateLabel(queryParams.returnDate)}`}
              {` • ${queryParams.adults} Adult${queryParams.adults > 1 ? "s" : ""} • ${
                queryParams.travelClass.charAt(0) + queryParams.travelClass.slice(1).toLowerCase()
              }`}
            </p>
          </div>
          <div className="w-16" /> {/* spacer for center alignment */}
        </div>
      </div>

      {/* 2. Top-level quick search panel */}
      <div className="max-w-6xl mx-auto px-4 md:px-8 mt-6">
        <details className="group bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl overflow-hidden shadow-sm">
          <summary className="p-4 flex items-center justify-between cursor-pointer select-none font-bold text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 uppercase tracking-wide">
            <span>Modify Flight Parameters</span>
            <span className="text-primary font-extrabold group-open:hidden">Edit</span>
            <span className="text-primary font-extrabold hidden group-open:inline">Collapse</span>
          </summary>
          <div className="p-4 border-t border-slate-100 dark:border-slate-800">
            <SearchForm initialParams={queryParams} onSubmit={handleFormChange} />
          </div>
        </details>
      </div>

      {/* 3. Main content area */}
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-6 flex flex-col lg:flex-row gap-6">
        {/* Sidebar Filters */}
        <FilterPanel
          minPrice={priceRange.min}
          maxPrice={priceRange.max}
          airlinesList={airlinesList}
          filters={filters}
          onChange={setFilters}
          isOpen={mobileFiltersOpen}
          onClose={() => setMobileFiltersOpen(false)}
        />

        {/* Content list */}
        <div className="flex-1 flex flex-col space-y-6">
          {dateProblem ? (
            <div role="status" className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-8 text-center">
              <AlertCircle className="w-10 h-10 text-amber-500 mx-auto mb-3" />
              <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">Check travel dates</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">{dateProblem} Edit your search dates above.</p>
            </div>
          ) : loading ? (
            // Skeleton Loader cards
            <div className="space-y-6">
              <div className="h-14 bg-slate-200 dark:bg-slate-800 rounded-2xl animate-pulse"></div>
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-44 bg-slate-200 dark:bg-slate-800 rounded-2xl animate-pulse"
                ></div>
              ))}
            </div>
          ) : error ? (
            // Error Panel
            <div className="bg-red-50 dark:bg-red-950/20 rounded-2xl border border-red-200 dark:border-red-900/50 p-8 text-center">
              <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
              <h3 className="text-lg font-bold text-red-800 dark:text-red-300">Flight Search Failed</h3>
              <p className="text-sm font-semibold text-red-600 dark:text-red-400 mt-2 max-w-md mx-auto">
                {error}
              </p>
              <button
                onClick={refetch}
                className="mt-6 inline-flex items-center space-x-2 bg-red-600 hover:bg-red-700 text-white font-bold py-2.5 px-6 rounded-xl transition-all cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry Search</span>
              </button>
            </div>
          ) : processedOffers.length === 0 ? (
            // Empty Results State
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-12 text-center shadow-sm">
              <AlertCircle className="w-12 h-12 text-slate-400 mx-auto mb-4" />
              <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">
                {offers.length > 0 ? "No Flights Match Your Filters" : "No Flights Found"}
              </h3>
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 mt-2 max-w-sm mx-auto">
                {offers.length > 0
                  ? "Try widening your price limit, stops or departure times for the current search."
                  : "No offers were returned for this search. Try different dates or airports."}
              </p>
              <button
                onClick={() => offers.length > 0 ? setFilters(defaultFilters(priceRange.max)) : onNavigate("/")}
                className="mt-6 text-sm font-bold text-primary hover:text-primary-hover cursor-pointer"
              >
                {offers.length > 0 ? "Clear filters" : "Search again"}
              </button>
            </div>
          ) : (
            // Success results
            <>
              {/* Sort Bar */}
              <SortBar
                currentSort={currentSort}
                onChange={setCurrentSort}
                resultsCount={processedOffers.length}
              />

              {(offers.some(o => o.price.currency === "EUR") ||
                offers.some(o => demoInrAmount(o.price.total, o.price.currency) === undefined)) && (
                <p className="text-xs text-slate-600 dark:text-slate-300 px-1">
                  EUR prices use a fixed demo rate of {DEMO_EUR_TO_INR} INR per EUR, not a live exchange quote.
                  Prices without a comparable INR amount appear last in Cheapest and Best, and are not affected by the INR price filter.
                </p>
              )}

              {/* Flight Offers List */}
              <div className="space-y-6">
                {processedOffers.map((offer) => (
                  <FlightCard key={offer.id} offer={offer} onShowToast={triggerToast} />
                ))}
              </div>

              {/* Price Calendar strip below the cards */}
              {queryParams.origin && queryParams.destination && (
                <div className="mt-8">
                  <PriceCalendar
                    origin={queryParams.origin}
                    destination={queryParams.destination}
                    departureDate={queryParams.departureDate}
                    returnDate={queryParams.returnDate}
                    onSelectDate={handleSelectDate}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Keep mobile filters reachable when the current filters hide all offers. */}
      {!loading && !error && offers.length > 0 && (
        <button
          onClick={() => setMobileFiltersOpen(true)}
          className="lg:hidden fixed bottom-6 right-6 bg-primary hover:bg-primary-hover text-white font-bold py-3.5 px-6 rounded-full shadow-xl shadow-primary/25 z-40 flex items-center space-x-2 border border-primary-hover active:scale-95 transition-all cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>Filter & Sort</span>
        </button>
      )}

      {/* Booking Mock Toast notification */}
      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white font-bold px-6 py-3.5 rounded-2xl shadow-xl animate-bounce text-sm">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
