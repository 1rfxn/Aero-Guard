import {
  ActionVerdict,
  BestOutdoorWindow,
  CityConfig,
  ConfidenceLevel,
  CurrentConditions,
  DashboardResponse,
  FogStatus,
  HourlyForecastPoint,
  ProfileThresholds,
  ReliabilityMetadata,
  VulnerabilityProfileId,
} from '@/types/aeroguard';

export const PRESET_PROFILES: Record<VulnerabilityProfileId, ProfileThresholds> = {
  elderly_heart: {
    id: 'elderly_heart',
    label: 'Elderly / Heart',
    description:
      'Older adults & cardiovascular sensitivity (strict cold-wave & fine particulate limits).',
    pm25SafeMax: 35,
    pm25CautionMax: 60,
    coldWaveTempC: 10,
    highHumidityPct: 82,
    lowVisibilityM: 1000,
  },
  asthma_respiratory: {
    id: 'asthma_respiratory',
    label: 'Asthma / Respiratory',
    description:
      'Airway hyper-reactivity & winter cold-air bronchospasm protection.',
    pm25SafeMax: 25,
    pm25CautionMax: 50,
    coldWaveTempC: 12,
    highHumidityPct: 78,
    lowVisibilityM: 1200,
  },
  general_commuter: {
    id: 'general_commuter',
    label: 'General Commuter',
    description:
      'Daily outdoor travel, visibility safety, and sustained smog exposure guard.',
    pm25SafeMax: 55,
    pm25CautionMax: 90,
    coldWaveTempC: 7,
    highHumidityPct: 88,
    lowVisibilityM: 800,
  },
};

interface OpenMeteoAirQualityResponse {
  utc_offset_seconds?: number;
  timezone?: string;
  current?: {
    time?: string;
    pm10?: number | null;
    pm2_5?: number | null;
    us_aqi?: number | null;
  };
  hourly?: {
    time?: string[];
    pm10?: Array<number | null>;
    pm2_5?: Array<number | null>;
    us_aqi?: Array<number | null>;
  };
}

interface OpenMeteoWeatherResponse {
  utc_offset_seconds?: number;
  timezone?: string;
  current?: {
    time?: string;
    temperature_2m?: number | null;
    relative_humidity_2m?: number | null;
    apparent_temperature?: number | null;
    wind_speed_10m?: number | null;
    weather_code?: number | null;
    visibility?: number | null;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    relative_humidity_2m?: Array<number | null>;
    visibility?: Array<number | null>;
  };
}

interface CachedSnapshot {
  cityId: string;
  conditions: CurrentConditions;
  hourly: HourlyForecastPoint[];
  savedAtIso: string;
}

const SNAPSHOT_PREFIX = 'aeroguard_snapshot_v1_';

function toUtcIsoWithOffset(
  rawTime: string | undefined,
  utcOffsetSeconds = 0
): string | null {
  if (!rawTime) return null;
  const trimmed = rawTime.trim();

  if (trimmed.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(trimmed)) {
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
  }

  // Open-Meteo with timezone=auto returns local wall-clock time without offset (e.g. "2026-12-19T16:15")
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(
    trimmed
  );
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? '0');

  const localAsUtcMs = Date.UTC(year, month, day, hour, minute, second);
  const utcMs = localAsUtcMs - utcOffsetSeconds * 1000;
  return new Date(utcMs).toISOString();
}

function categorizeUsAqi(usAqi: number): string {
  if (usAqi <= 50) return 'Good';
  if (usAqi <= 100) return 'Moderate';
  if (usAqi <= 150) return 'Unhealthy for Sensitive Groups';
  if (usAqi <= 200) return 'Unhealthy';
  if (usAqi <= 300) return 'Very Unhealthy';
  return 'Hazardous';
}

function classifyFogStatus(
  visibilityM: number,
  humidityPct: number,
  weatherCode: number
): { fogStatus: FogStatus; fogLabel: string } {
  const isWmoFog = weatherCode === 45 || weatherCode === 48;

  if (visibilityM < 250 || (isWmoFog && visibilityM < 500)) {
    return {
      fogStatus: 'DENSE_FOG',
      fogLabel: 'Dense Fog (Severe Visibility Hazard)',
    };
  }
  if (visibilityM < 1000 || isWmoFog) {
    return {
      fogStatus: 'MODERATE_FOG',
      fogLabel: 'Moderate Fog (Traps Ground Smog)',
    };
  }
  if (visibilityM < 3000 || humidityPct >= 82) {
    return { fogStatus: 'HAZE_MIST', fogLabel: 'Winter Haze / Mist' };
  }
  return { fogStatus: 'CLEAR', fogLabel: 'Clear Visibility' };
}

function formatLocalTimeLabel(
  isoString: string,
  timeZone: string
): { label: string; hour: number } {
  const date = new Date(isoString);
  let safeTz = timeZone || 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: safeTz });
  } catch {
    safeTz = 'UTC';
  }

  const label = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);

  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    hour: '2-digit',
    hour12: false,
  }).format(date);

  return {
    label,
    hour: Number.parseInt(hourStr, 10) % 24,
  };
}

function evaluatePointRisk(
  pm25: number,
  temperatureC: number,
  humidityPct: number,
  visibilityM: number,
  profile: ProfileThresholds
): { verdict: ActionVerdict; riskScore: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;

  if (pm25 > profile.pm25CautionMax) {
    score += 70 + Math.min(30, (pm25 - profile.pm25CautionMax) * 0.5);
    reasons.push(
      `PM2.5 is ${pm25} µg/m³ (exceeds ${profile.label} avoid limit of ${profile.pm25CautionMax} µg/m³).`
    );
  } else if (pm25 > profile.pm25SafeMax) {
    score +=
      40 +
      ((pm25 - profile.pm25SafeMax) /
        Math.max(1, profile.pm25CautionMax - profile.pm25SafeMax)) *
        25;
    reasons.push(
      `PM2.5 is elevated at ${pm25} µg/m³ (above safe limit of ${profile.pm25SafeMax} µg/m³).`
    );
  } else {
    score += (pm25 / Math.max(1, profile.pm25SafeMax)) * 30;
  }

  if (temperatureC <= profile.coldWaveTempC) {
    const coldDelta = profile.coldWaveTempC - temperatureC;
    score += 18 + Math.min(15, coldDelta * 2);
    reasons.push(
      `Cold temperature (${temperatureC}°C) stresses airways and cardiovascular load (threshold ≤ ${profile.coldWaveTempC}°C).`
    );
  }

  if (visibilityM < profile.lowVisibilityM) {
    score += 15;
    reasons.push(
      `Low visibility (${visibilityM} m) indicates fog/smog trapping particulates near ground level.`
    );
  } else if (humidityPct >= profile.highHumidityPct && pm25 > profile.pm25SafeMax) {
    score += 8;
    reasons.push(
      `High winter humidity (${humidityPct}%) combines with particulates to worsen breathing discomfort.`
    );
  }

  let verdict: ActionVerdict = 'SAFE';
  if (pm25 > profile.pm25CautionMax || score >= 70) {
    verdict = 'AVOID_OUTDOORS';
  } else if (
    pm25 > profile.pm25SafeMax ||
    temperatureC <= profile.coldWaveTempC ||
    visibilityM < profile.lowVisibilityM ||
    score >= 40
  ) {
    verdict = 'CAUTION';
  }

  if (reasons.length === 0) {
    reasons.push(
      `PM2.5 (${pm25} µg/m³), temperature (${temperatureC}°C), and visibility (${visibilityM} m) are within comfortable bounds.`
    );
  }

  return {
    verdict,
    riskScore: Math.round(score),
    reasons,
  };
}

function scoreHourlySeries(
  hourlyRaw: Array<Omit<HourlyForecastPoint, 'riskScore' | 'verdict'>>,
  profile: ProfileThresholds
): HourlyForecastPoint[] {
  return hourlyRaw.map((point) => {
    const { verdict, riskScore } = evaluatePointRisk(
      point.pm25,
      point.temperatureC,
      point.humidityPct,
      point.visibilityM,
      profile
    );
    return {
      ...point,
      riskScore,
      verdict,
    };
  });
}

function findBestOutdoorWindow(
  hourly: HourlyForecastPoint[],
  timezone: string,
  profile: ProfileThresholds
): BestOutdoorWindow {
  if (hourly.length === 0) {
    const nowIso = new Date().toISOString();
    const { label } = formatLocalTimeLabel(nowIso, timezone);
    return {
      startIso: nowIso,
      endIso: nowIso,
      startLocalLabel: label,
      endLocalLabel: label,
      avgPm25: 0,
      avgUsAqi: 0,
      avgTempC: 0,
      verdict: 'CAUTION',
      summary: '24-hour forecast unavailable; check again shortly.',
      isCurrentWindowOptimal: false,
    };
  }

  const windowSize = Math.min(2, hourly.length);
  let bestStartIdx = 0;
  let bestAdjustedScore = Number.POSITIVE_INFINITY;

  for (let i = 0; i <= hourly.length - windowSize; i++) {
    const slice = hourly.slice(i, i + windowSize);
    const avgRisk = slice.reduce((sum, p) => sum + p.riskScore, 0) / slice.length;
    const isNightHour = slice.some((p) => p.localHour < 7 || p.localHour >= 21);
    const adjusted = avgRisk + (isNightHour ? 8 : 0);

    if (adjusted < bestAdjustedScore) {
      bestAdjustedScore = adjusted;
      bestStartIdx = i;
    }
  }

  const chosen = hourly.slice(bestStartIdx, bestStartIdx + windowSize);
  const startPoint = chosen[0];
  const lastPoint = chosen[chosen.length - 1];
  const endMs = Date.parse(lastPoint.timestampIso) + 60 * 60 * 1000;
  const endIso = new Date(endMs).toISOString();
  const endLabel = formatLocalTimeLabel(endIso, timezone).label;

  const avgPm25 = Number(
    (chosen.reduce((s, p) => s + p.pm25, 0) / chosen.length).toFixed(1)
  );
  const avgUsAqi = Math.round(
    chosen.reduce((s, p) => s + p.usAqi, 0) / chosen.length
  );
  const avgTempC = Number(
    (chosen.reduce((s, p) => s + p.temperatureC, 0) / chosen.length).toFixed(1)
  );
  const avgHumidity = Math.round(
    chosen.reduce((s, p) => s + p.humidityPct, 0) / chosen.length
  );
  const avgVis = Math.round(
    chosen.reduce((s, p) => s + p.visibilityM, 0) / chosen.length
  );

  const { verdict } = evaluatePointRisk(
    avgPm25,
    avgTempC,
    avgHumidity,
    avgVis,
    profile
  );

  const isCurrentWindowOptimal = bestStartIdx === 0;
  const summary =
    verdict === 'AVOID_OUTDOORS'
      ? `Lowest exposure window is ${startPoint.localTimeLabel}–${endLabel} (avg PM2.5 ${avgPm25} µg/m³), but air remains hazardous — keep activity indoors.`
      : isCurrentWindowOptimal
        ? `Right now (${startPoint.localTimeLabel}–${endLabel}) is your clearest 2-hour window (avg PM2.5 ${avgPm25} µg/m³, ${avgTempC}°C).`
        : `Best outdoor window is ${startPoint.localTimeLabel}–${endLabel} (avg PM2.5 ${avgPm25} µg/m³, ${avgTempC}°C).`;

  return {
    startIso: startPoint.timestampIso,
    endIso,
    startLocalLabel: startPoint.localTimeLabel,
    endLocalLabel: endLabel,
    avgPm25,
    avgUsAqi,
    avgTempC,
    verdict,
    summary,
    isCurrentWindowOptimal,
  };
}

function buildGuidanceText(
  city: CityConfig,
  conditions: CurrentConditions,
  verdict: ActionVerdict,
  profile: ProfileThresholds,
  bestWindow: BestOutdoorWindow
): { headline: string; advice: string; aiAdvisorNote: string } {
  const maskAdvice =
    conditions.pm25 > profile.pm25SafeMax
      ? 'Wear a well-fitted N95/FFP2 mask if stepping outside'
      : 'No heavy mask needed for brief errands';
  const coldAdvice =
    conditions.temperatureC <= profile.coldWaveTempC
      ? 'and cover your nose/mouth with a warm scarf to prevent cold-air airway irritation.'
      : 'and stay hydrated in dry winter air.';

  if (verdict === 'SAFE') {
    return {
      headline: `Safe for outdoor activity (${profile.label})`,
      advice: `Air quality is currently manageable at ${conditions.pm25} µg/m³ PM2.5 and ${conditions.temperatureC}°C. ${bestWindow.summary}`,
      aiAdvisorNote: `Air and temperature in ${city.name} are favorable for ${profile.label} activity right now. Best clear-air window continues through ${bestWindow.endLocalLabel}.`,
    };
  }

  if (verdict === 'CAUTION') {
    const delayHint =
      !bestWindow.isCurrentWindowOptimal && bestWindow.verdict === 'SAFE'
        ? `Delay walks or outdoor errands until ${bestWindow.startLocalLabel} when conditions clear.`
        : `Limit strenuous outdoor exertion to 20–30 minutes and carry a warm layer.`;

    return {
      headline: `Use caution outdoors (${profile.label})`,
      advice: `${delayHint} ${
        conditions.fogStatus === 'DENSE_FOG' ||
        conditions.fogStatus === 'MODERATE_FOG'
          ? 'Fog is trapping surface particulates; wear an N95 mask if commuting.'
          : ''
      }`.trim(),
      aiAdvisorNote: `Conditions in ${city.name} require pacing for ${profile.label} users (${conditions.pm25} µg/m³ PM2.5, ${conditions.temperatureC}°C). ${maskAdvice} ${coldAdvice}`,
    };
  }

  const windowNote =
    bestWindow.verdict !== 'AVOID_OUTDOORS'
      ? `Wait until ${bestWindow.startLocalLabel}–${bestWindow.endLocalLabel} if you must step out.`
      : `Keep windows sealed, run indoor air filtration if available, and postpone non-essential outdoor trips.`;

  return {
    headline: `Avoid outdoors — high winter health risk (${profile.label})`,
    advice: `PM2.5 is ${conditions.pm25} µg/m³ with ${conditions.temperatureC}°C temperature. ${windowNote}`,
    aiAdvisorNote: `In ${city.name}, winter particulate load (${conditions.pm25} µg/m³) poses high risk for ${profile.label} users. ${maskAdvice} ${coldAdvice} Prefer indoor light stretching until ${bestWindow.startLocalLabel}.`,
  };
}

function computeAgeMinutes(timestampIso: string | null, nowMs: number): number | null {
  if (!timestampIso) return null;
  const parsed = Date.parse(timestampIso);
  if (Number.isNaN(parsed)) return null;
  return Math.max(0, Math.round((nowMs - parsed) / 60000));
}

function classifyConfidence(ageMinutes: number): {
  confidence: ConfidenceLevel;
  badgeLabel: string;
} {
  if (ageMinutes < 30) {
    return {
      confidence: 'FRESH',
      badgeLabel: `Live · Updated ${ageMinutes}m ago`,
    };
  }
  if (ageMinutes <= 90) {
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

function saveBrowserSnapshot(snapshot: CachedSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${SNAPSHOT_PREFIX}${snapshot.cityId}`,
      JSON.stringify(snapshot)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function readBrowserSnapshot(cityId: string): CachedSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${SNAPSHOT_PREFIX}${cityId}`);
    if (!raw) return null;
    return JSON.parse(raw) as CachedSnapshot;
  } catch {
    return null;
  }
}

async function fetchDirectOpenMeteo(
  city: CityConfig,
  nowMs: number
): Promise<{
  conditions: CurrentConditions;
  hourlyRaw: Array<Omit<HourlyForecastPoint, 'riskScore' | 'verdict'>>;
  resolvedTimezone: string;
}> {
  const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(
    city.latitude
  )}&longitude=${encodeURIComponent(
    city.longitude
  )}&current=pm2_5,pm10,us_aqi&hourly=pm2_5,pm10,us_aqi&timezone=auto&forecast_days=2`;

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
    city.latitude
  )}&longitude=${encodeURIComponent(
    city.longitude
  )}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code,visibility&hourly=temperature_2m,relative_humidity_2m,visibility&timezone=auto&forecast_days=2`;

  const [aqRes, weatherRes] = await Promise.all([
    fetch(aqUrl, { cache: 'no-store' }),
    fetch(weatherUrl, { cache: 'no-store' }),
  ]);

  if (!aqRes.ok || !weatherRes.ok) {
    throw new Error(
      `Open-Meteo upstream error (AQ=${aqRes.status}, Weather=${weatherRes.status})`
    );
  }

  const aqData = (await aqRes.json()) as OpenMeteoAirQualityResponse;
  const weatherData = (await weatherRes.json()) as OpenMeteoWeatherResponse;

  const pm25 = aqData.current?.pm2_5;
  const pm10 = aqData.current?.pm10;
  const usAqi = aqData.current?.us_aqi;
  const temperatureC = weatherData.current?.temperature_2m;
  const humidityPct = weatherData.current?.relative_humidity_2m;
  const visibilityM = weatherData.current?.visibility ?? 5000;
  const windSpeedKmh = weatherData.current?.wind_speed_10m ?? 0;
  const weatherCode = weatherData.current?.weather_code ?? 0;

  if (
    pm25 === null ||
    pm25 === undefined ||
    Number.isNaN(pm25) ||
    temperatureC === null ||
    temperatureC === undefined ||
    Number.isNaN(temperatureC)
  ) {
    throw new Error(
      'Open-Meteo returned incomplete critical telemetry (PM2.5 or temperature missing)'
    );
  }

  const aqOffset = aqData.utc_offset_seconds ?? 0;
  const weatherOffset = weatherData.utc_offset_seconds ?? aqOffset;

  const aqTimestampIso = toUtcIsoWithOffset(aqData.current?.time, aqOffset);
  const weatherTimestampIso = toUtcIsoWithOffset(
    weatherData.current?.time,
    weatherOffset
  );

  if (!aqTimestampIso || !weatherTimestampIso) {
    throw new Error('Open-Meteo returned unparseable reading timestamps');
  }

  const aqMs = Date.parse(aqTimestampIso);
  const weatherMs = Date.parse(weatherTimestampIso);
  const readingTimestampIso = new Date(Math.min(aqMs, weatherMs)).toISOString();

  const resolvedPm10 = pm10 ?? Math.round(pm25 * 1.45);
  const resolvedAqi = usAqi ?? Math.round(pm25 * 2.5);
  const resolvedHumidity = humidityPct ?? 65;

  const { fogStatus, fogLabel } = classifyFogStatus(
    visibilityM,
    resolvedHumidity,
    weatherCode
  );

  const conditions: CurrentConditions = {
    pm25: Number(pm25.toFixed(1)),
    pm10: Number(resolvedPm10.toFixed(1)),
    usAqi: Math.round(resolvedAqi),
    aqiCategory: categorizeUsAqi(resolvedAqi),
    temperatureC: Number(temperatureC.toFixed(1)),
    humidityPct: Math.round(resolvedHumidity),
    visibilityM: Math.round(visibilityM),
    windSpeedKmh: Number(windSpeedKmh.toFixed(1)),
    weatherCode,
    fogStatus,
    fogLabel,
    aqTimestampIso,
    weatherTimestampIso,
    readingTimestampIso,
  };

  const resolvedTimezone =
    weatherData.timezone || aqData.timezone || city.timezone || 'UTC';

  const weatherMap = new Map<
    string,
    { temp: number; humidity: number; visibility: number }
  >();
  const wTimes = weatherData.hourly?.time ?? [];
  for (let i = 0; i < wTimes.length; i++) {
    const iso = toUtcIsoWithOffset(wTimes[i], weatherOffset);
    if (!iso) continue;
    weatherMap.set(iso, {
      temp: weatherData.hourly?.temperature_2m?.[i] ?? conditions.temperatureC,
      humidity:
        weatherData.hourly?.relative_humidity_2m?.[i] ?? conditions.humidityPct,
      visibility: weatherData.hourly?.visibility?.[i] ?? conditions.visibilityM,
    });
  }

  const hourlyRaw: Array<Omit<HourlyForecastPoint, 'riskScore' | 'verdict'>> = [];
  const aqTimes = aqData.hourly?.time ?? [];
  const cutoffStart = nowMs - 30 * 60 * 1000;

  for (let i = 0; i < aqTimes.length && hourlyRaw.length < 24; i++) {
    const iso = toUtcIsoWithOffset(aqTimes[i], aqOffset);
    if (!iso) continue;
    if (Date.parse(iso) < cutoffStart) continue;

    const hPm25 = aqData.hourly?.pm2_5?.[i];
    if (hPm25 === null || hPm25 === undefined || Number.isNaN(hPm25)) continue;

    const w = weatherMap.get(iso);
    const { label, hour } = formatLocalTimeLabel(iso, resolvedTimezone);
    const hPm10 = aqData.hourly?.pm10?.[i] ?? hPm25 * 1.4;
    const hAqi = aqData.hourly?.us_aqi?.[i] ?? hPm25 * 2.4;

    hourlyRaw.push({
      timestampIso: iso,
      localTimeLabel: label,
      localHour: hour,
      pm25: Number(hPm25.toFixed(1)),
      pm10: Number(hPm10.toFixed(1)),
      usAqi: Math.round(hAqi),
      temperatureC: Number((w?.temp ?? conditions.temperatureC).toFixed(1)),
      humidityPct: Math.round(w?.humidity ?? conditions.humidityPct),
      visibilityM: Math.round(w?.visibility ?? conditions.visibilityM),
    });
  }

  return { conditions, hourlyRaw, resolvedTimezone };
}

function buildDashboardFromParts(
  city: CityConfig,
  profile: ProfileThresholds,
  conditions: CurrentConditions,
  hourly: HourlyForecastPoint[],
  reliability: ReliabilityMetadata,
  nowMs: number
): DashboardResponse {
  const pointEval = evaluatePointRisk(
    conditions.pm25,
    conditions.temperatureC,
    conditions.humidityPct,
    conditions.visibilityM,
    profile
  );

  const bestWindow = findBestOutdoorWindow(hourly, city.timezone, profile);
  const { headline, advice, aiAdvisorNote } = buildGuidanceText(
    city,
    conditions,
    pointEval.verdict,
    profile,
    bestWindow
  );

  return {
    city,
    profile,
    conditions,
    reliability,
    assessment: {
      verdict: pointEval.verdict,
      headline,
      advice,
      aiAdvisorNote,
      aiSource: 'deterministic',
      reasons: pointEval.reasons,
      bestWindow,
    },
    hourly,
    generatedAtIso: new Date(nowMs).toISOString(),
  };
}

export async function fetchDashboardDirectFromOpenMeteo(
  city: CityConfig,
  profileId: VulnerabilityProfileId,
  simulateStale = false
): Promise<DashboardResponse> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const profile =
    PRESET_PROFILES[profileId] ?? PRESET_PROFILES.asthma_respiratory;

  if (simulateStale) {
    let cached = readBrowserSnapshot(city.id);
    if (!cached) {
      try {
        const seeded = await fetchDirectOpenMeteo(city, nowMs);
        cached = {
          cityId: city.id,
          conditions: seeded.conditions,
          hourly: scoreHourlySeries(seeded.hourlyRaw, profile),
          savedAtIso: nowIso,
        };
        saveBrowserSnapshot(cached);
      } catch {
        // Fall through to error if neither cache nor live feed is available
      }
    }

    if (cached) {
      const age =
        computeAgeMinutes(cached.conditions.readingTimestampIso, nowMs) ?? 120;
      const reScored = scoreHourlySeries(cached.hourly, profile);
      const cityWithTz = { ...city, timezone: city.timezone || 'UTC' };
      return buildDashboardFromParts(
        cityWithTz,
        profile,
        cached.conditions,
        reScored,
        {
          confidence: 'STALE_FALLBACK',
          badgeLabel: `Stale / Cached · Last updated ${Math.max(1, Math.round(age / 60))}h ago`,
          readingAgeMinutes: age,
          fallbackUsed: true,
          source: 'dynamodb-snapshot',
          lastSyncedIso: cached.savedAtIso,
          stalenessWarning:
            'Simulated upstream stall: serving last verified cached snapshot.',
          checks: {
            aqTimestampIso: cached.conditions.aqTimestampIso,
            weatherTimestampIso: cached.conditions.weatherTimestampIso,
            aqAgeMinutes: age,
            weatherAgeMinutes: age,
            upstreamHealthy: false,
          },
        },
        nowMs
      );
    }
  }

  try {
    const live = await fetchDirectOpenMeteo(city, nowMs);
    const resolvedCity: CityConfig = {
      ...city,
      timezone: live.resolvedTimezone || city.timezone,
    };

    const aqAge =
      computeAgeMinutes(live.conditions.aqTimestampIso, nowMs) ?? 0;
    const weatherAge =
      computeAgeMinutes(live.conditions.weatherTimestampIso, nowMs) ?? 0;
    const effectiveAge = Math.max(aqAge, weatherAge);

    const { confidence, badgeLabel } = classifyConfidence(effectiveAge);
    const scoredHourly = scoreHourlySeries(live.hourlyRaw, profile);

    if (confidence !== 'STALE_FALLBACK') {
      saveBrowserSnapshot({
        cityId: resolvedCity.id,
        conditions: live.conditions,
        hourly: scoredHourly,
        savedAtIso: nowIso,
      });

      return buildDashboardFromParts(
        resolvedCity,
        profile,
        live.conditions,
        scoredHourly,
        {
          confidence,
          badgeLabel,
          readingAgeMinutes: effectiveAge,
          fallbackUsed: false,
          source: 'open-meteo-live',
          lastSyncedIso: nowIso,
          stalenessWarning:
            confidence === 'AGING'
              ? `Live sensor feed is ${effectiveAge} minutes old (within 30–90m aging window).`
              : null,
          checks: {
            aqTimestampIso: live.conditions.aqTimestampIso,
            weatherTimestampIso: live.conditions.weatherTimestampIso,
            aqAgeMinutes: aqAge,
            weatherAgeMinutes: weatherAge,
            upstreamHealthy: true,
          },
        },
        nowMs
      );
    }

    const cached = readBrowserSnapshot(resolvedCity.id);
    if (
      cached &&
      Date.parse(cached.conditions.readingTimestampIso) >
        Date.parse(live.conditions.readingTimestampIso)
    ) {
      const cachedAge =
        computeAgeMinutes(cached.conditions.readingTimestampIso, nowMs) ??
        effectiveAge;
      const reScored = scoreHourlySeries(cached.hourly, profile);
      return buildDashboardFromParts(
        resolvedCity,
        profile,
        cached.conditions,
        reScored,
        {
          confidence: 'STALE_FALLBACK',
          badgeLabel,
          readingAgeMinutes: cachedAge,
          fallbackUsed: true,
          source: 'dynamodb-snapshot',
          lastSyncedIso: cached.savedAtIso,
          stalenessWarning: `Live upstream reading was ${effectiveAge}m old. Serving last verified snapshot.`,
          checks: {
            aqTimestampIso: live.conditions.aqTimestampIso,
            weatherTimestampIso: live.conditions.weatherTimestampIso,
            aqAgeMinutes: aqAge,
            weatherAgeMinutes: weatherAge,
            upstreamHealthy: false,
          },
        },
        nowMs
      );
    }

    return buildDashboardFromParts(
      resolvedCity,
      profile,
      live.conditions,
      scoredHourly,
      {
        confidence: 'STALE_FALLBACK',
        badgeLabel,
        readingAgeMinutes: effectiveAge,
        fallbackUsed: false,
        source: 'open-meteo-live',
        lastSyncedIso: nowIso,
        stalenessWarning: `Upstream telemetry is ${effectiveAge} minutes old (>90m threshold).`,
        checks: {
          aqTimestampIso: live.conditions.aqTimestampIso,
          weatherTimestampIso: live.conditions.weatherTimestampIso,
          aqAgeMinutes: aqAge,
          weatherAgeMinutes: weatherAge,
          upstreamHealthy: false,
        },
      },
      nowMs
    );
  } catch (err) {
    const cached = readBrowserSnapshot(city.id);
    if (cached) {
      const cachedAge =
        computeAgeMinutes(cached.conditions.readingTimestampIso, nowMs) ?? 120;
      const reScored = scoreHourlySeries(cached.hourly, profile);
      return buildDashboardFromParts(
        city,
        profile,
        cached.conditions,
        reScored,
        {
          confidence: 'STALE_FALLBACK',
          badgeLabel: `Stale / Cached · Last updated ${Math.max(1, Math.round(cachedAge / 60))}h ago`,
          readingAgeMinutes: cachedAge,
          fallbackUsed: true,
          source: 'dynamodb-snapshot',
          lastSyncedIso: cached.savedAtIso,
          stalenessWarning: `Open-Meteo live feed unavailable. Serving cached snapshot from ${cachedAge}m ago.`,
          checks: {
            aqTimestampIso: cached.conditions.aqTimestampIso,
            weatherTimestampIso: cached.conditions.weatherTimestampIso,
            aqAgeMinutes: cachedAge,
            weatherAgeMinutes: cachedAge,
            upstreamHealthy: false,
          },
        },
        nowMs
      );
    }

    throw err instanceof Error
      ? err
      : new Error('Unable to fetch live telemetry from Open-Meteo.');
  }
}
