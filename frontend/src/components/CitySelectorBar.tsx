'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Globe,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { searchCities } from '@/lib/api';
import { CityConfig, GeocodingResult } from '@/types/aeroguard';

interface CitySelectorBarProps {
  presets: CityConfig[];
  selectedCity: CityConfig;
  onSelectCity: (city: CityConfig) => void;
}

export function CitySelectorBar({
  presets,
  selectedCity,
  onSelectCity,
}: CitySelectorBarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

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
    setGeoError(null);
  }

  function handleUseMyLocation() {
    setGeoError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Browser geolocation is not supported on this device.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        const tz =
          Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

        onSelectCity({
          id: `gps_${lat.toFixed(3)}_${lon.toFixed(3)}`,
          name: `My Location (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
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
          setGeoError('Location permission denied. Allow access or search a city.');
        } else if (err.code === err.TIMEOUT) {
          setGeoError('Location lookup timed out. Try searching your city.');
        } else {
          setGeoError('Unable to determine your current coordinates.');
        }
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  }

  const isPresetActive = presets.some((p) => p.id === selectedCity.id);

  return (
    <section
      aria-label="City Selector"
      className="mb-6 rounded-2xl border border-slate-800 bg-slate-900/85 p-4 shadow-md"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Search Input + Use My Location */}
        <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
          <div ref={containerRef} className="relative flex-1 max-w-md">
            <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 focus-within:border-sky-500">
              <Search className="h-4 w-4 shrink-0 text-sky-400" />
              <input
                type="text"
                aria-label="Search any city worldwide"
                placeholder="Search any city (e.g., Jaipur, London, Tokyo)..."
                value={query}
                onFocus={() => {
                  if (results.length > 0) setDropdownOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setDropdownOpen(false);
                }}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
              {searching && (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-400" />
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
                  className="text-slate-400 hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {dropdownOpen && (query.trim().length >= 2 || searchError) && (
              <div
                role="listbox"
                className="absolute left-0 right-0 z-30 mt-1.5 overflow-hidden rounded-xl border border-slate-700 bg-slate-950 shadow-2xl"
              >
                {searchError ? (
                  <p className="px-3.5 py-2.5 text-xs text-rose-300">{searchError}</p>
                ) : results.length === 0 && !searching ? (
                  <p className="px-3.5 py-2.5 text-xs text-slate-400">
                    No matching cities found for &ldquo;{query.trim()}&rdquo;.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-800/80">
                    {results.map((hit) => {
                      const sub = [hit.admin1, hit.country].filter(Boolean).join(', ');
                      return (
                        <li key={hit.id}>
                          <button
                            type="button"
                            onClick={() => handlePickResult(hit)}
                            className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-slate-900"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-white">
                                {hit.name}
                              </p>
                              <p className="truncate text-xs text-slate-400">
                                {sub || 'Global Location'}
                              </p>
                            </div>
                            <span className="shrink-0 text-[11px] font-mono text-slate-500">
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
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
          >
            {locating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Crosshair className="h-4 w-4" />
            )}
            {locating ? 'Locating...' : 'Use My Location'}
          </button>
        </div>

        {/* Active Location Indicator */}
        <div className="flex items-center gap-2 text-xs text-slate-300">
          {isPresetActive ? (
            <MapPin className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          ) : (
            <Globe className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          )}
          <span>
            Active: <strong className="text-white">{selectedCity.name}</strong>
            {selectedCity.region ? ` · ${selectedCity.region}` : ''}
            <span className="ml-1.5 font-mono text-[11px] text-slate-400">
              ({selectedCity.latitude.toFixed(2)}°, {selectedCity.longitude.toFixed(2)}°)
            </span>
          </span>
        </div>
      </div>

      {geoError && (
        <p className="mt-2 text-xs text-amber-300">{geoError}</p>
      )}

      {/* Quick-Select Presets */}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Quick Select:
        </span>
        {presets.map((city) => {
          const active = city.id === selectedCity.id;
          return (
            <button
              key={city.id}
              type="button"
              onClick={() => {
                setGeoError(null);
                onSelectCity(city);
              }}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                active
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700/80 bg-slate-950/70 text-slate-300 hover:border-slate-600 hover:text-white'
              }`}
            >
              {city.name}
            </button>
          );
        })}

        {!isPresetActive && (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/50 bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-200">
            <Globe className="h-3 w-3" />
            {selectedCity.name}
          </span>
        )}
      </div>
    </section>
  );
}
