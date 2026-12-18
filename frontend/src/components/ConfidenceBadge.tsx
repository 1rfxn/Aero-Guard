'use client';

import { AlertTriangle, RefreshCw } from 'lucide-react';
import { ReliabilityMetadata } from '@/types/aeroguard';

interface ConfidenceBadgeProps {
  reliability: ReliabilityMetadata;
  readingTimestampIso?: string;
  inlineOnly?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
}

function formatStaleAgeHours(ageMinutes: number): string {
  if (ageMinutes < 60) {
    return '<1h ago';
  }
  const hours = Math.round(ageMinutes / 60);
  return `${hours}h ago`;
}

function formatVerifiedTimestamp(iso?: string): string {
  if (!iso) return 'earlier';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return 'earlier';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(parsed));
}

export function ConfidenceBadge({
  reliability,
  readingTimestampIso,
  inlineOnly = false,
  refreshing = false,
  onRefresh,
}: ConfidenceBadgeProps) {
  const age = Math.max(0, reliability.readingAgeMinutes);

  const badgeConfig = {
    FRESH: {
      label: `Live · Updated ${age}m ago`,
      pillClass: 'border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]',
      dotClass: 'bg-[#15803D]',
    },
    AGING: {
      label: `Aging · Updated ${age}m ago`,
      pillClass: 'border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]',
      dotClass: 'bg-[#B45309]',
    },
    STALE_FALLBACK: {
      label: `Stale / Cached · Last updated ${formatStaleAgeHours(age)}`,
      pillClass: 'border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]',
      dotClass: 'bg-[#B45309]',
    },
  }[reliability.confidence];

  if (inlineOnly) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <span
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums ${badgeConfig.pillClass}`}
          title={`AQ age: ${reliability.checks.aqAgeMinutes ?? '—'}m · Weather age: ${reliability.checks.weatherAgeMinutes ?? '—'}m · Source: ${reliability.source}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${badgeConfig.dotClass}`} />
          {badgeConfig.label}
        </span>

        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label="Refresh Open-Meteo data"
            title="Re-fetch live Open-Meteo telemetry"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition hover:border-[#CBD5E1] hover:text-[#0F172A] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        )}
      </div>
    );
  }

  // Only render the stale banner when state is STALE_FALLBACK (>90m or API fallback)
  if (reliability.confidence !== 'STALE_FALLBACK') {
    return null;
  }

  const timestampLabel = formatVerifiedTimestamp(
    readingTimestampIso ?? reliability.lastSyncedIso
  );

  return (
    <div
      role="alert"
      className="flex items-center gap-2 rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-3.5 py-2 text-xs text-[#B45309]"
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      <p className="leading-snug">
        Upstream air-quality data is delayed or unavailable. Showing the last
        verified reading from{' '}
        <span className="font-semibold tabular-nums">{timestampLabel}</span>{' '}
        while monitoring continues.
      </p>
    </div>
  );
}
