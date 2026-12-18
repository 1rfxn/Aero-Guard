import {
  CityConfig,
  ConfidenceLevel,
  CurrentConditions,
  HourlyForecastPoint,
  ProfileThresholds,
  ReliabilityMetadata,
  StoredSnapshot,
} from '../types.js';
import { StorageAdapter } from '../storage/storageAdapter.js';
import { fetchOpenMeteoConditions, OpenMeteoFetchResult } from './openMeteo.js';
import { scoreHourlySeries } from './riskEngine.js';

export interface GuardedTelemetryResult {
  conditions: CurrentConditions;
  hourly: HourlyForecastPoint[];
  reliability: ReliabilityMetadata;
}

export interface StalenessOptions {
  nowMs?: number;
  freshMaxMinutes?: number;
  agingMaxMinutes?: number;
  simulateStale?: boolean;
  fetcher?: (city: CityConfig, nowMs: number) => Promise<OpenMeteoFetchResult>;
}

export function computeAgeMinutes(timestampIso: string | null, nowMs: number): number | null {
  if (!timestampIso) return null;
  const parsed = Date.parse(timestampIso);
  if (Number.isNaN(parsed)) return null;
  return Math.max(0, Math.round((nowMs - parsed) / 60000));
}

export function classifyConfidence(
  ageMinutes: number,
  freshMaxMinutes = 30,
  agingMaxMinutes = 90
): { confidence: ConfidenceLevel; badgeLabel: string } {
  if (ageMinutes < freshMaxMinutes) {
    return {
      confidence: 'FRESH',
      badgeLabel: `Live · Updated ${ageMinutes}m ago`,
    };
  }
  if (ageMinutes <= agingMaxMinutes) {
    return {
      confidence: 'AGING',
      badgeLabel: `Aging · Updated ${ageMinutes}m ago`,
    };
  }
  const hours = Math.max(1, Math.round(ageMinutes / 60));
  return {
    confidence: 'STALE_FALLBACK',
    badgeLabel: `Stale / Cached · Last updated ${hours}h ago`,
  };
}

export async function getReliableTelemetry(
  city: CityConfig,
  profile: ProfileThresholds,
  storage: StorageAdapter,
  options: StalenessOptions = {}
): Promise<GuardedTelemetryResult> {
  const nowMs = options.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const freshMax =
    options.freshMaxMinutes ??
    Number(process.env.FRESH_THRESHOLD_MINUTES ?? 30);
  const agingMax =
    options.agingMaxMinutes ??
    Number(process.env.AGING_THRESHOLD_MINUTES ?? 90);
  const fetcher = options.fetcher ?? fetchOpenMeteoConditions;

  let liveError: string | null = null;
  let liveResult: OpenMeteoFetchResult | null = null;

  if (options.simulateStale) {
    liveError = 'Simulated upstream stall (>90m stale feed demo mode).';
  } else {
    try {
      liveResult = await fetcher(city, nowMs);
    } catch (err) {
      liveError = err instanceof Error ? err.message : 'Unknown upstream fetch error';
    }
  }

  if (liveResult) {
    const { conditions, hourlyRaw } = liveResult;
    const aqAge = computeAgeMinutes(conditions.aqTimestampIso, nowMs) ?? 0;
    const weatherAge = computeAgeMinutes(conditions.weatherTimestampIso, nowMs) ?? 0;
    const effectiveAge = Math.max(aqAge, weatherAge);

    const { confidence, badgeLabel } = classifyConfidence(
      effectiveAge,
      freshMax,
      agingMax
    );

    const scoredHourly = scoreHourlySeries(hourlyRaw, profile);

    if (confidence !== 'STALE_FALLBACK') {
      const snapshotToSave: StoredSnapshot = {
        cityId: city.id,
        conditions,
        hourly: scoredHourly,
        savedAtIso: nowIso,
        source: 'open-meteo-live',
      };
      await storage.saveSnapshot(snapshotToSave);

      return {
        conditions,
        hourly: scoredHourly,
        reliability: {
          confidence,
          badgeLabel,
          readingAgeMinutes: effectiveAge,
          fallbackUsed: false,
          source: 'open-meteo-live',
          lastSyncedIso: nowIso,
          stalenessWarning:
            confidence === 'AGING'
              ? `Live sensor feed is ${effectiveAge} minutes old (within 30–90m aging window). Next refresh in progress.`
              : null,
          checks: {
            aqTimestampIso: conditions.aqTimestampIso,
            weatherTimestampIso: conditions.weatherTimestampIso,
            aqAgeMinutes: aqAge,
            weatherAgeMinutes: weatherAge,
            upstreamHealthy: true,
          },
        },
      };
    }

    // Live data arrived but is older than 90m -> check if we have a newer snapshot, else fall back cleanly with warning
    const cached = await storage.getLatestSnapshot(city.id);
    if (cached && Date.parse(cached.conditions.readingTimestampIso) > Date.parse(conditions.readingTimestampIso)) {
      const cachedAge = computeAgeMinutes(cached.conditions.readingTimestampIso, nowMs) ?? effectiveAge;
      const reScored = scoreHourlySeries(cached.hourly, profile);
      return {
        conditions: cached.conditions,
        hourly: reScored,
        reliability: {
          confidence: 'STALE_FALLBACK',
          badgeLabel: 'Stale / Fallback',
          readingAgeMinutes: cachedAge,
          fallbackUsed: true,
          source: 'dynamodb-snapshot',
          lastSyncedIso: cached.savedAtIso,
          stalenessWarning: `Live upstream reading was ${effectiveAge}m old (> ${agingMax}m limit). Serving last verified DynamoDB snapshot from ${cached.savedAtIso}.`,
          checks: {
            aqTimestampIso: conditions.aqTimestampIso,
            weatherTimestampIso: conditions.weatherTimestampIso,
            aqAgeMinutes: aqAge,
            weatherAgeMinutes: weatherAge,
            upstreamHealthy: false,
          },
        },
      };
    }

    // Even if no newer cached snapshot exists, flag live reading explicitly as STALE_FALLBACK and warn user
    return {
      conditions,
      hourly: scoredHourly,
      reliability: {
        confidence: 'STALE_FALLBACK',
        badgeLabel: 'Stale / Fallback',
        readingAgeMinutes: effectiveAge,
        fallbackUsed: false,
        source: 'open-meteo-live',
        lastSyncedIso: nowIso,
        stalenessWarning: `Warning: Upstream telemetry is ${effectiveAge} minutes old (> ${agingMax}m threshold). Treat outdoor safety guidance conservatively.`,
        checks: {
          aqTimestampIso: conditions.aqTimestampIso,
          weatherTimestampIso: conditions.weatherTimestampIso,
          aqAgeMinutes: aqAge,
          weatherAgeMinutes: weatherAge,
          upstreamHealthy: false,
        },
      },
    };
  }

  // Upstream failed or simulated stale -> fall back to last known DynamoDB/local snapshot
  const fallback = await storage.getLatestSnapshot(city.id);
  if (fallback) {
    const fallbackAge =
      computeAgeMinutes(fallback.conditions.readingTimestampIso, nowMs) ?? 120;
    const reScored = scoreHourlySeries(fallback.hourly, profile);

    return {
      conditions: fallback.conditions,
      hourly: reScored,
      reliability: {
        confidence: 'STALE_FALLBACK',
        badgeLabel: 'Stale / Fallback',
        readingAgeMinutes: fallbackAge,
        fallbackUsed: true,
        source:
          fallback.source === 'simulated-spike'
            ? 'simulated-spike'
            : 'dynamodb-snapshot',
        lastSyncedIso: fallback.savedAtIso,
        stalenessWarning: `Live Open-Meteo feed unavailable (${liveError ?? 'stale'}). Showing last saved DynamoDB snapshot from ${fallbackAge}m ago — verify locally before going outdoors.`,
        checks: {
          aqTimestampIso: fallback.conditions.aqTimestampIso,
          weatherTimestampIso: fallback.conditions.weatherTimestampIso,
          aqAgeMinutes: fallbackAge,
          weatherAgeMinutes: fallbackAge,
          upstreamHealthy: false,
        },
      },
    };
  }

  throw new Error(
    `No live telemetry (${liveError}) and no cached DynamoDB snapshot available for ${city.name}.`
  );
}
