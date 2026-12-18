'use client';

import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BestOutdoorWindow,
  HourlyForecastPoint,
  ProfileThresholds,
} from '@/types/aeroguard';

interface ClearAirChartProps {
  hourly: HourlyForecastPoint[];
  bestWindow: BestOutdoorWindow;
  profile: ProfileThresholds;
}

export function ClearAirChart({
  hourly,
  bestWindow,
  profile,
}: ClearAirChartProps) {
  const bestStartPoint = hourly.find((h) => h.timestampIso === bestWindow.startIso);
  const bestEndIdx = hourly.findIndex((h) => h.timestampIso === bestWindow.startIso) + 1;
  const bestEndPoint =
    bestEndIdx > 0 && bestEndIdx < hourly.length
      ? hourly[bestEndIdx]
      : bestStartPoint;

  return (
    <section className="rounded-lg border border-[#E2E8F0] bg-white p-5">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-[#0F172A]">
            24-Hour Air Quality Forecast
          </h3>
          <p className="text-xs text-[#64748B]">
            Projected PM2.5 (µg/m³) for{' '}
            <strong className="font-medium text-[#0F172A]">{profile.label}</strong>
            {' · '}
            Caution threshold at{' '}
            <span className="tabular-nums font-medium text-[#0F172A]">
              {profile.pm25CautionMax} µg/m³
            </span>
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs text-[#475569]">
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <span className="h-2.5 w-2.5 rounded-sm border border-[#15803D]/50 bg-[#DCFCE7]" />
            Safe Window ({bestWindow.startLocalLabel}–{bestWindow.endLocalLabel})
          </span>
        </div>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={hourly} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
            <XAxis
              dataKey="localTimeLabel"
              stroke="#64748B"
              fontSize={11}
              tickLine={false}
              interval={2}
            />
            <YAxis
              stroke="#64748B"
              fontSize={11}
              tickLine={false}
              unit=" µg"
              width={56}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFFFF',
                borderColor: '#E2E8F0',
                borderRadius: '8px',
                fontSize: '12px',
                color: '#0F172A',
                boxShadow: 'none',
              }}
              formatter={(value: number, name: string) => {
                if (name === 'pm25') return [`${value} µg/m³`, 'PM2.5'];
                return [value, name];
              }}
              labelFormatter={(label, payload) => {
                const pt = payload?.[0]?.payload as HourlyForecastPoint | undefined;
                if (!pt) return String(label);
                return `${label} · ${pt.temperatureC}°C · ${pt.verdict.replace('_', ' ')}`;
              }}
            />

            {bestStartPoint && bestEndPoint && (
              <ReferenceArea
                x1={bestStartPoint.localTimeLabel}
                x2={bestEndPoint.localTimeLabel}
                fill="#DCFCE7"
                fillOpacity={0.85}
                stroke="#15803D"
                strokeOpacity={0.35}
              />
            )}

            <ReferenceLine
              y={profile.pm25CautionMax}
              stroke="#B45309"
              strokeDasharray="4 4"
              label={{
                value: `Threshold ${profile.pm25CautionMax}`,
                position: 'insideTopRight',
                fill: '#B45309',
                fontSize: 11,
              }}
            />

            <Area
              type="monotone"
              dataKey="pm25"
              stroke="#1E293B"
              strokeWidth={2}
              fill="#94A3B8"
              fillOpacity={0.16}
              activeDot={{ r: 4, fill: '#0F4C81', stroke: '#FFFFFF', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
