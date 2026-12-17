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
    <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-lg font-semibold text-white">
            24-Hour PM2.5 Trend & Clear Air Window
          </h3>
          <p className="text-xs text-slate-400">
            Green shaded band marks the lowest-risk 2-hour window for{' '}
            <strong className="text-slate-200">{profile.label}</strong>. Dashed line is
            your caution threshold ({profile.pm25CautionMax} µg/m³).
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/40 ring-1 ring-emerald-400" />
            Best Window ({bestWindow.startLocalLabel}–{bestWindow.endLocalLabel})
          </span>
        </div>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={hourly} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="pm25Gradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.45} />
                <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis
              dataKey="localTimeLabel"
              stroke="#94a3b8"
              fontSize={11}
              interval={2}
            />
            <YAxis
              stroke="#94a3b8"
              fontSize={11}
              unit=" µg"
              width={56}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0b1222',
                borderColor: '#334155',
                borderRadius: '12px',
                fontSize: '12px',
                color: '#f8fafc',
              }}
              formatter={(value: number, name: string) => {
                if (name === 'pm25') return [`${value} µg/m³`, 'PM2.5'];
                return [value, name];
              }}
              labelFormatter={(label, payload) => {
                const pt = payload?.[0]?.payload as HourlyForecastPoint | undefined;
                if (!pt) return String(label);
                return `${label} · ${pt.temperatureC}°C · Verdict: ${pt.verdict.replace('_', ' ')}`;
              }}
            />

            {bestStartPoint && bestEndPoint && (
              <ReferenceArea
                x1={bestStartPoint.localTimeLabel}
                x2={bestEndPoint.localTimeLabel}
                fill="#10b981"
                fillOpacity={0.18}
                stroke="#34d399"
                strokeOpacity={0.4}
              />
            )}

            <ReferenceLine
              y={profile.pm25CautionMax}
              stroke="#f59e0b"
              strokeDasharray="4 4"
              label={{
                value: `Avoid > ${profile.pm25CautionMax}`,
                position: 'insideTopRight',
                fill: '#fbbf24',
                fontSize: 11,
              }}
            />

            <Area
              type="monotone"
              dataKey="pm25"
              stroke="#38bdf8"
              strokeWidth={2.5}
              fillOpacity={1}
              fill="url(#pm25Gradient)"
              activeDot={{ r: 5, fill: '#38bdf8', stroke: '#0f172a', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
