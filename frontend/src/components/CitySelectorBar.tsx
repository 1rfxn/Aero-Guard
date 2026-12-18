'use client';

import { useEffect, useRef, useState } from 'react';
import { Crosshair, Loader2, Search, X } from 'lucide-react';
import { searchCities } from '@/lib/api';
import { CityConfig, GeocodingResult } from '@/types/aeroguard';

interface CitySearchControlProps {
  onSelectCity: (city: CityConfig) => void;
  onGeoError?: (message: string | null) => void;
}

export function CitySearchControl({
  onSelectCity,
  onGeoError,
}: CitySearchControlProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const hits = await searchCities(trimmed, controller.signal);
        setResults(hits);
        setDropdownOpen(true);
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setSearchError('Could not load city suggestions.');
          setResults([]);
        }
      } finally {
        setSearching(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function handlePickResult(hit: GeocodingResult) {
    const regionParts = [hit.admin1, hit.country].filter(Boolean);
    const lat = Number(hit.latitude.toFixed(4));
    const lon = Number(hit.longitude.toFixed(4));
    const slug = hit.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

    onSelectCity({
      id: `${slug || 'city'}_${lat.toFixed(2)}_${lon.toFixed(2)}`,
      name: hit.name,
      region: regionParts.join(', ') || 'Global',
      pinCode: hit.country_code ?? 'GLOBAL',
      latitude: lat,
      longitude: lon,
      timezone: hit.timezone || 'UTC',
    });

    setQuery('');
    setResults([]);
    setDropdownOpen(false);
    onGeoError?.(null);
  }

  function handleUseMyLocation() {
    onGeoError?.(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onGeoError?.('Browser geolocation is not supported on this device.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

        onSelectCity({
          id: `gps_${lat.toFixed(3)}_${lon.toFixed(3)}`,
          name: `Current Location (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
          region: 'GPS Coordinates',
          pinCode: 'GPS',
          latitude: lat,
          longitude: lon,
          timezone: tz,
        });
        setLocating(false);
        setDropdownOpen(false);
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          onGeoError?.(
            'Location permission denied. Allow browser access or search a city.'
          );
        } else if (err.code === err.TIMEOUT) {
          onGeoError?.('Location lookup timed out. Try searching your city.');
        } else {
          onGeoError?.('Unable to determine your current coordinates.');
        }
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
      <div ref={containerRef} className="relative flex-1 min-w-[220px] sm:max-w-xs lg:max-w-sm">
        <div className="flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 focus-within:border-[#0F4C81] focus-within:bg-white">
          <Search className="h-4 w-4 shrink-0 text-[#64748B]" />
          <input
            type="text"
            aria-label="Search any city worldwide"
            placeholder="Search any city (e.g., Jaipur, London)..."
            value={query}
            onFocus={() => {
              if (results.length > 0) setDropdownOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setDropdownOpen(false);
            }}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
          />
          {searching && (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#0F4C81]" />
          )}
          {query && !searching && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setResults([]);
                setDropdownOpen(false);
              }}
              aria-label="Clear city search"
              className="text-[#64748B] hover:text-[#0F172A]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {dropdownOpen && (query.trim().length >= 2 || searchError) && (
          <div
            role="listbox"
            className="absolute left-0 right-0 z-30 mt-1.5 overflow-hidden rounded-lg border border-[#E2E8F0] bg-white shadow-sm"
          >
            {searchError ? (
              <p className="px-3 py-2 text-xs text-[#B91C1C]">{searchError}</p>
            ) : results.length === 0 && !searching ? (
              <p className="px-3 py-2 text-xs text-[#64748B]">
                No matching cities found for &ldquo;{query.trim()}&rdquo;.
              </p>
            ) : (
              <ul className="divide-y divide-[#E2E8F0]">
                {results.map((hit) => {
                  const sub = [hit.admin1, hit.country].filter(Boolean).join(', ');
                  return (
                    <li key={hit.id}>
                      <button
                        type="button"
                        onClick={() => handlePickResult(hit)}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition hover:bg-[#F8FAFC]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#0F172A]">
                            {hit.name}
                          </p>
                          <p className="truncate text-xs text-[#64748B]">
                            {sub || 'Global Location'}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#64748B]">
                          {hit.latitude.toFixed(2)}, {hit.longitude.toFixed(2)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={handleUseMyLocation}
        disabled={locating}
        className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition hover:bg-[#F8FAFC] disabled:opacity-50"
      >
        {locating ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F4C81]" />
        ) : (
          <Crosshair className="h-3.5 w-3.5 text-[#0F4C81]" />
        )}
        {locating ? 'Locating...' : 'Use My Location'}
      </button>
    </div>
  );
}
