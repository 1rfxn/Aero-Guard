'use client';

import { AlertOctagon, AlertTriangle, Clock, ShieldCheck, X } from 'lucide-react';
import {
  ReliabilityMetadata,
  RiskAssessment,
  SimulateSpikeResponse,
} from '@/types/aeroguard';
import { ConfidenceBadge } from './ConfidenceBadge';

interface VerdictBannerProps {
  assessment: RiskAssessment;
  reliability: ReliabilityMetadata;
  readingTimestampIso: string;
  cityName: string;
  region: string;
  refreshing: boolean;
  onRefresh: () => void;
  lastSpikeTrace: SimulateSpikeResponse | null;
  onDismissSpikeTrace?: () => void;
}

export function VerdictBanner({
  assessment,
  reliability,
  readingTimestampIso,
  cityName,
  region,
  refreshing,
  onRefresh,
  lastSpikeTrace,
  onDismissSpikeTrace,
}: VerdictBannerProps) {
  const verdictStyle = {
    SAFE: {
      badge: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]',
      label: 'SAFE',
      icon: <ShieldCheck className="h-4 w-4 text-[#15803D]" />,
      accentBorder: 'border-l-[#15803D]',
    },
    CAUTION: {
      badge: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
      label: 'CAUTION',
      icon: <AlertTriangle className="h-4 w-4 text-[#B45309]" />,
      accentBorder: 'border-l-[#B45309]',
    },
    AVOID_OUTDOORS: {
      badge: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]',
      label: 'AVOID OUTDOORS',
      icon: <AlertOctagon className="h-4 w-4 text-[#B91C1C]" />,
      accentBorder: 'border-l-[#B91C1C]',
    },
  }[assessment.verdict];

  return (
    <div className="space-y-2.5">
      <section
        aria-label="Health Advisory"
        className={`rounded-lg border border-[#E2E8F0] border-l-4 ${verdictStyle.accentBorder} bg-white p-5`}
      >
        {/* Card Header: Verdict Badge + 3-State Freshness Badge + Refresh + Location */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold tracking-wide ${verdictStyle.badge}`}
            >
              {verdictStyle.icon}
              {verdictStyle.label}
            </span>

            <ConfidenceBadge
              reliability={reliability}
              readingTimestampIso={readingTimestampIso}
              inlineOnly
              refreshing={refreshing}
              onRefresh={onRefresh}
            />

            {lastSpikeTrace && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-[#FEE2E2] px-2 py-1 text-[11px] font-semibold tracking-wide text-[#B91C1C]">
                TEST EVENT · Synthetic Spike
                {onDismissSpikeTrace && (
                  <button
                    type="button"
                    onClick={onDismissSpikeTrace}
                    aria-label="Dismiss synthetic demo badge"
                    className="ml-0.5 rounded hover:bg-white/60"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            )}
          </div>

          <div className="text-right">
            <span className="text-sm font-medium text-[#0F172A]">{cityName}</span>
            {region && (
              <span className="ml-1.5 text-xs text-[#64748B]">{region}</span>
            )}
          </div>
        </div>

        {/* Main Advisory Body */}
        <div className="mt-4 grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="space-y-2.5 xl:col-span-8">
            <h2 className="text-lg font-semibold tracking-tight text-[#0F172A]">
              {assessment.headline}
            </h2>
            <p className="text-sm leading-relaxed text-[#475569]">
              {assessment.advice}
            </p>
            <p className="text-xs leading-relaxed text-[#475569]">
              <span className="font-semibold text-[#0F172A]">
                Guidance ({assessment.aiSource === 'amazon-bedrock' ? 'Bedrock' : 'Clinical Rules'}):{' '}
              </span>
              {assessment.aiAdvisorNote}
            </p>
          </div>

          {/* Best Outdoor Window Sub-box */}
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 xl:col-span-4">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              <Clock className="h-3.5 w-3.5 text-[#0F4C81]" />
              Best Outdoor Window (24h)
            </div>
            <p className="mt-1.5 text-base font-semibold tabular-nums text-[#0F172A]">
              {assessment.bestWindow.startLocalLabel} –{' '}
              {assessment.bestWindow.endLocalLabel}
            </p>
            <p className="mt-1 text-xs tabular-nums text-[#475569]">
              Avg PM2.5 <strong className="text-[#0F172A]">{assessment.bestWindow.avgPm25} µg/m³</strong>
              {' · '}
              Temp <strong className="text-[#0F172A]">{assessment.bestWindow.avgTempC}°C</strong>
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">
              {assessment.bestWindow.summary}
            </p>
          </div>
        </div>

        {/* Clinical Factors */}
        <ul className="mt-4 flex flex-wrap gap-2 border-t border-[#E2E8F0] pt-3">
          {assessment.reasons.map((reason) => (
            <li
              key={reason}
              className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs text-[#475569]"
            >
              {reason}
            </li>
          ))}
        </ul>
      </section>

      {/* Single-line Stale Banner directly below the verdict card (ONLY when Stale/Cached) */}
      <ConfidenceBadge
        reliability={reliability}
        readingTimestampIso={readingTimestampIso}
      />
    </div>
  );
}
