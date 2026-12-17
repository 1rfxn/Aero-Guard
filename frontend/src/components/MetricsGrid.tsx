'use client';

import { CloudFog, Droplets, Gauge, Thermometer, Wind } from 'lucide-react';
import { CurrentConditions, ProfileThresholds } from '@/types/aeroguard';

interface MetricsGridProps {
  conditions: CurrentConditions;
  profile: ProfileThresholds;
}

export function MetricsGrid({ conditions, profile }: MetricsGridProps) {
  const pm25Tone =
    conditions.pm25 > profile.pm25CautionMax
      ? 'text-rose-400'
      : conditions.pm25 > profile.pm25SafeMax
        ? 'text-amber-400'
        : 'text-emerald-400';

  const tempTone =
    conditions.temperatureC <= profile.coldWaveTempC
      ? 'text-sky-300'
      : 'text-slate-100';

  const fogTone =
    conditions.fogStatus === 'DENSE_FOG'
      ? 'text-rose-400'
      : conditions.fogStatus === 'MODERATE_FOG'
        ? 'text-amber-400'
        : 'text-emerald-300';

  const visibilityKm = (conditions.visibilityM / 1000).toFixed(1);

  return (
    <section
      aria-label="Live Environmental Metrics"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
          <span>Particulate Matter</span>
          <Wind className="h-4 w-4 text-sky-400" />
        </div>
        <div className="mt-3 flex items-baseline gap-2">
          <span className={`text-3xl font-bold ${pm25Tone}`}>{conditions.pm25}</span>
          <span className="text-sm text-slate-400">µg/m³ PM2.5</span>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          PM10: <strong className="text-slate-200">{conditions.pm10} µg/m³</strong>
          {' · '}
          Limit: ≤ {profile.pm25SafeMax} µg/m³
        </p>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
          <span>US AQI Index</span>
          <Gauge className="h-4 w-4 text-sky-400" />
        </div>
        <div className="mt-3 flex items-baseline gap-2">
          <span className="text-3xl font-bold text-white">{conditions.usAqi}</span>
          <span className="text-sm text-slate-400">US AQI</span>
        </div>
        <p className="mt-2 text-xs font-medium text-slate-300">
          Category: <span className="text-sky-300">{conditions.aqiCategory}</span>
        </p>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
          <span>Temperature & Humidity</span>
          <Thermometer className="h-4 w-4 text-sky-400" />
        </div>
        <div className="mt-3 flex items-baseline gap-3">
          <span className={`text-3xl font-bold ${tempTone}`}>
            {conditions.temperatureC}°C
          </span>
          <span className="inline-flex items-center gap-1 text-sm text-slate-300">
            <Droplets className="h-3.5 w-3.5 text-sky-400" />
            {conditions.humidityPct}% RH
          </span>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Wind: <strong className="text-slate-200">{conditions.windSpeedKmh} km/h</strong>
          {' · '}
          Cold-wave alert ≤ {profile.coldWaveTempC}°C
        </p>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
          <span>Visibility & Fog</span>
          <CloudFog className="h-4 w-4 text-sky-400" />
        </div>
        <div className="mt-3 flex items-baseline gap-2">
          <span className={`text-3xl font-bold ${fogTone}`}>{visibilityKm} km</span>
          <span className="text-sm text-slate-400">
            ({conditions.visibilityM} m)
          </span>
        </div>
        <p className="mt-2 text-xs font-medium text-slate-300">{conditions.fogLabel}</p>
      </div>
    </section>
  );
}
