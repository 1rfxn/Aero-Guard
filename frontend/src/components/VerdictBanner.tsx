'use client';

import {
  AlertOctagon,
  AlertTriangle,
  Clock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { RiskAssessment } from '@/types/aeroguard';

interface VerdictBannerProps {
  assessment: RiskAssessment;
  cityName: string;
}

export function VerdictBanner({ assessment, cityName }: VerdictBannerProps) {
  const theme = {
    SAFE: {
      container:
        'border-emerald-500/40 bg-gradient-to-br from-emerald-950/70 via-slate-900 to-slate-900',
      badge: 'bg-emerald-500 text-slate-950',
      label: 'SAFE',
      icon: <ShieldCheck className="h-8 w-8 text-emerald-400" />,
      accentText: 'text-emerald-300',
    },
    CAUTION: {
      container:
        'border-amber-500/40 bg-gradient-to-br from-amber-950/60 via-slate-900 to-slate-900',
      badge: 'bg-amber-400 text-slate-950',
      label: 'CAUTION',
      icon: <AlertTriangle className="h-8 w-8 text-amber-400" />,
      accentText: 'text-amber-300',
    },
    AVOID_OUTDOORS: {
      container:
        'border-rose-500/50 bg-gradient-to-br from-rose-950/75 via-slate-900 to-slate-900',
      badge: 'bg-rose-500 text-white',
      label: 'AVOID OUTDOORS',
      icon: <AlertOctagon className="h-8 w-8 text-rose-400" />,
      accentText: 'text-rose-300',
    },
  }[assessment.verdict];

  return (
    <section
      aria-label="Action Verdict"
      className={`rounded-2xl border p-6 shadow-xl ${theme.container}`}
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            {theme.icon}
            <span
              className={`rounded-lg px-3.5 py-1 text-sm font-extrabold tracking-wider ${theme.badge}`}
            >
              {theme.label}
            </span>
            <span className="text-sm font-medium text-slate-400">
              {cityName} Winter Safety Verdict
            </span>
          </div>

          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            {assessment.headline}
          </h2>

          <p className="max-w-3xl text-base leading-relaxed text-slate-200">
            {assessment.advice}
          </p>

          <div className="flex items-start gap-2.5 rounded-xl border border-slate-700/70 bg-slate-950/60 px-4 py-3 text-sm text-slate-300">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
            <div>
              <span className="font-semibold text-sky-300">
                Winter Health Companion (
                {assessment.aiSource === 'amazon-bedrock'
                  ? 'Amazon Bedrock'
                  : 'Rule-Guided Advisor'}
                ):{' '}
              </span>
              {assessment.aiAdvisorNote}
            </div>
          </div>
        </div>

        <div className="shrink-0 rounded-xl border border-slate-700/80 bg-slate-950/75 p-4 lg:w-80">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-400">
            <Clock className="h-4 w-4" />
            Best Outdoor Window (24h)
          </div>
          <p className={`mt-2 text-xl font-bold ${theme.accentText}`}>
            {assessment.bestWindow.startLocalLabel} –{' '}
            {assessment.bestWindow.endLocalLabel}
          </p>
          <p className="mt-1 text-xs text-slate-300">
            Avg PM2.5: <strong>{assessment.bestWindow.avgPm25} µg/m³</strong> · Temp:{' '}
            <strong>{assessment.bestWindow.avgTempC}°C</strong>
          </p>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            {assessment.bestWindow.summary}
          </p>
        </div>
      </div>

      <ul className="mt-4 flex flex-wrap gap-2 border-t border-slate-800/80 pt-4">
        {assessment.reasons.map((reason) => (
          <li
            key={reason}
            className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-1.5 text-xs text-slate-300"
          >
            {reason}
          </li>
        ))}
      </ul>
    </section>
  );
}
