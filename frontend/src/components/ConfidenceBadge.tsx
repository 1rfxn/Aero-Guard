'use client';

import { AlertTriangle, CheckCircle2, Clock, Database, ShieldAlert } from 'lucide-react';
import { ReliabilityMetadata } from '@/types/aeroguard';

interface ConfidenceBadgeProps {
  reliability: ReliabilityMetadata;
}

export function ConfidenceBadge({ reliability }: ConfidenceBadgeProps) {
  const styles = {
    FRESH: {
      pill: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
      icon: <CheckCircle2 className="h-4 w-4 text-emerald-400" />,
      dot: 'bg-emerald-400',
    },
    AGING: {
      pill: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
      icon: <Clock className="h-4 w-4 text-amber-400" />,
      dot: 'bg-amber-400',
    },
    STALE_FALLBACK: {
      pill: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
      icon: <ShieldAlert className="h-4 w-4 text-rose-400" />,
      dot: 'bg-rose-400',
    },
  }[reliability.confidence];

  const sourceLabel =
    reliability.source === 'dynamodb-snapshot'
      ? 'DynamoDB Fallback Snapshot'
      : reliability.source === 'simulated-spike'
        ? 'Simulated Demo Snapshot'
        : 'Open-Meteo Live Feed';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <span
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold tracking-wide ${styles.pill}`}
        >
          <span className={`h-2 w-2 rounded-full ${styles.dot}`} />
          {styles.icon}
          Data Confidence: {reliability.badgeLabel}
        </span>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-1 text-xs text-slate-300">
          <Database className="h-3.5 w-3.5 text-sky-400" />
          Source: {sourceLabel}
        </span>

        <span className="text-xs text-slate-400">
          Sensor Age: <strong className="text-slate-200">{reliability.readingAgeMinutes}m</strong>
          {' · '}
          AQ {reliability.checks.aqAgeMinutes ?? '—'}m / Weather {reliability.checks.weatherAgeMinutes ?? '—'}m
        </span>
      </div>

      {reliability.stalenessWarning && (
        <div
          role="alert"
          className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
            reliability.confidence === 'STALE_FALLBACK'
              ? 'border-rose-500/40 bg-rose-950/40 text-rose-200'
              : 'border-amber-500/40 bg-amber-950/40 text-amber-200'
          }`}
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">
              {reliability.fallbackUsed
                ? 'Staleness Guard Activated — Serving Last Verified Snapshot'
                : 'Telemetry Freshness Notice'}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed opacity-90">
              {reliability.stalenessWarning}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
