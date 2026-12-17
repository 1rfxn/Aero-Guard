import {
  ActionVerdict,
  BestOutdoorWindow,
  CurrentConditions,
  HourlyForecastPoint,
  ProfileThresholds,
} from '../types.js';
import { formatLocalTimeLabel } from './openMeteo.js';

export function evaluatePointRisk(
  pm25: number,
  temperatureC: number,
  humidityPct: number,
  visibilityM: number,
  profile: ProfileThresholds
): { verdict: ActionVerdict; riskScore: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;

  // PM2.5 component (primary winter health driver)
  if (pm25 > profile.pm25CautionMax) {
    score += 70 + Math.min(30, (pm25 - profile.pm25CautionMax) * 0.5);
    reasons.push(
      `PM2.5 is ${pm25} µg/m³ (exceeds ${profile.label} avoid limit of ${profile.pm25CautionMax} µg/m³).`
    );
  } else if (pm25 > profile.pm25SafeMax) {
    score += 40 + ((pm25 - profile.pm25SafeMax) / Math.max(1, profile.pm25CautionMax - profile.pm25SafeMax)) * 25;
    reasons.push(
      `PM2.5 is elevated at ${pm25} µg/m³ (above safe limit of ${profile.pm25SafeMax} µg/m³).`
    );
  } else {
    score += (pm25 / Math.max(1, profile.pm25SafeMax)) * 30;
  }

  // Cold-wave / airway constriction factor
  if (temperatureC <= profile.coldWaveTempC) {
    const coldDelta = profile.coldWaveTempC - temperatureC;
    score += 18 + Math.min(15, coldDelta * 2);
    reasons.push(
      `Cold temperature (${temperatureC}°C) stresses airways and cardiovascular load (threshold ≤ ${profile.coldWaveTempC}°C).`
    );
  }

  // Fog / visibility & stagnant inversion trapping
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

export function scoreHourlySeries(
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

export function findBestOutdoorWindow(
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

  // Evaluate contiguous 2-hour windows over the next 24h.
  // Slightly prefer waking daytime hours (07:00 - 20:00) via a small tie-breaker penalty for late night.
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

export function buildGuidanceText(
  conditions: CurrentConditions,
  verdict: ActionVerdict,
  profile: ProfileThresholds,
  bestWindow: BestOutdoorWindow
): { headline: string; advice: string } {
  if (verdict === 'SAFE') {
    return {
      headline: `Safe for outdoor activity (${profile.label})`,
      advice: `Air quality is currently manageable at ${conditions.pm25} µg/m³ PM2.5 and ${conditions.temperatureC}°C. ${bestWindow.summary}`,
    };
  }

  if (verdict === 'CAUTION') {
    const delayHint = !bestWindow.isCurrentWindowOptimal && bestWindow.verdict === 'SAFE'
      ? `Delay walks or outdoor errands until ${bestWindow.startLocalLabel} when conditions clear.`
      : `Limit strenuous outdoor exertion to 20–30 minutes and carry a warm layer.`;

    return {
      headline: `Use caution outdoors (${profile.label})`,
      advice: `${delayHint} ${conditions.fogStatus === 'DENSE_FOG' || conditions.fogStatus === 'MODERATE_FOG' ? 'Fog is trapping surface particulates; wear an N95 mask if commuting.' : ''}`.trim(),
    };
  }

  const windowNote =
    bestWindow.verdict !== 'AVOID_OUTDOORS'
      ? `Wait until ${bestWindow.startLocalLabel}–${bestWindow.endLocalLabel} if you must step out.`
      : `Keep windows sealed, run indoor air filtration if available, and postpone non-essential outdoor trips.`;

  return {
    headline: `Avoid outdoors — high winter health risk (${profile.label})`,
    advice: `PM2.5 is ${conditions.pm25} µg/m³ with ${conditions.temperatureC}°C temperature. ${windowNote}`,
  };
}
