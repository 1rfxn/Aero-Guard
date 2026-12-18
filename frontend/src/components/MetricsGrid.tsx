'use client';

import { Droplets, Gauge, Info, Thermometer, Wind } from 'lucide-react';
import { CurrentConditions, ProfileThresholds } from '@/types/aeroguard';

interface MetricsGridProps {
  conditions: CurrentConditions;
  profile: ProfileThresholds;
}

export function MetricsGrid({ conditions, profile }: MetricsGridProps) {
  const pm25Badge =
    conditions.pm25 > profile.pm25CautionMax
      ? 'text-[#B91C1C]'
      : conditions.pm25 > profile.pm25SafeMax
        ? 'text-[#B45309]'
        : 'text-[#15803D]';

  const visibilityKm = (conditions.visibilityM / 1000).toFixed(1);

  return (
    <section
      aria-label="Environmental Metrics"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* PM2.5 */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            PM2.5
          </span>
          <span
            title="Fine inhalable particles (≤2.5 µm) that penetrate deep into the lungs and bloodstream."
            className="inline-flex items-center gap-1 text-[#64748B]"
          >
            <Info className="h-3.5 w-3.5" />
            <Wind className="h-3.5 w-3.5 text-[#0F4C81]" />
          </span>
        </div>
        <div className="mt-2.5 flex items-baseline gap-1.5">
          <span className={`text-2xl font-semibold tabular-nums ${pm25Badge}`}>
            {conditions.pm25}
          </span>
          <span className="text-xs text-[#64748B]">µg/m³</span>
        </div>
        <p className="mt-1.5 text-xs tabular-nums text-[#475569]">
          Safe limit ≤ {profile.pm25SafeMax} µg/m³
        </p>
        <p className="mt-1 text-[11px] text-[#64748B]">
          Fine particles reaching deep airways.
        </p>
      </div>

      {/* PM10 */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            PM10
          </span>
          <span
            title="Coarse inhalable dust, smoke, and pollen particles (≤10 µm) affecting upper airways."
            className="inline-flex items-center gap-1 text-[#64748B]"
          >
            <Info className="h-3.5 w-3.5" />
            <Wind className="h-3.5 w-3.5 text-[#0F4C81]" />
          </span>
        </div>
        <div className="mt-2.5 flex items-baseline gap-1.5">
          <span className="text-2xl font-semibold tabular-nums text-[#0F172A]">
            {conditions.pm10}
          </span>
          <span className="text-xs text-[#64748B]">µg/m³</span>
        </div>
        <p className="mt-1.5 text-xs tabular-nums text-[#475569]">
          Wind {conditions.windSpeedKmh} km/h
        </p>
        <p className="mt-1 text-[11px] text-[#64748B]">
          Coarse dust &amp; surface soot load.
        </p>
      </div>

      {/* US AQI */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            US AQI
          </span>
          <span
            title="Standardized 0–500 air quality index based on US EPA particulate breakpoints."
            className="inline-flex items-center gap-1 text-[#64748B]"
          >
            <Info className="h-3.5 w-3.5" />
            <Gauge className="h-3.5 w-3.5 text-[#0F4C81]" />
          </span>
        </div>
        <div className="mt-2.5 flex items-baseline gap-1.5">
          <span className="text-2xl font-semibold tabular-nums text-[#0F172A]">
            {conditions.usAqi}
          </span>
          <span className="text-xs text-[#64748B]">Index</span>
        </div>
        <p className="mt-1.5 truncate text-xs font-medium text-[#0F4C81]">
          {conditions.aqiCategory}
        </p>
        <p className="mt-1 text-[11px] text-[#64748B]">
          Standardized 0–500 air risk scale.
        </p>
      </div>

      {/* Temperature / Humidity & Visibility */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            Temp / Humidity
          </span>
          <span
            title="Ambient winter temperature, relative humidity, and surface visibility/fog status."
            className="inline-flex items-center gap-1 text-[#64748B]"
          >
            <Info className="h-3.5 w-3.5" />
            <Thermometer className="h-3.5 w-3.5 text-[#0F4C81]" />
          </span>
        </div>
        <div className="mt-2.5 flex items-baseline gap-2.5">
          <span className="text-2xl font-semibold tabular-nums text-[#0F172A]">
            {conditions.temperatureC}°C
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-medium tabular-nums text-[#475569]">
            <Droplets className="h-3 w-3 text-[#0F4C81]" />
            {conditions.humidityPct}% RH
          </span>
        </div>
        <p className="mt-1.5 truncate text-xs tabular-nums text-[#475569]">
          Visibility {visibilityKm} km · {conditions.fogLabel}
        </p>
        <p className="mt-1 text-[11px] text-[#64748B]">
          Cold air &amp; fog trap ground smog.
        </p>
      </div>
    </section>
  );
}
