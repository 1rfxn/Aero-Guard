import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { CITIES, PROFILES, getProfileById, resolveCity } from '../config/cities.js';
import { fetchOpenMeteoConditions } from '../services/openMeteo.js';
import { generateHealthNote } from '../services/recommendationService.js';
import {
  buildGuidanceText,
  evaluatePointRisk,
  findBestOutdoorWindow,
  scoreHourlySeries,
} from '../services/riskEngine.js';
import { getReliableTelemetry } from '../services/stalenessGuard.js';
import { getStorageAdapter } from '../storage/storageAdapter.js';
import { DashboardResponse } from '../types.js';
import { jsonResponse } from './httpUtils.js';

export async function handler(
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyStructuredResultV2> {
  if (event.requestContext?.http?.method === 'OPTIONS') {
    return jsonResponse(204, {});
  }

  const routePath = event.rawPath ?? '';
  if (routePath.endsWith('/health') || routePath.endsWith('/meta')) {
    return jsonResponse(200, {
      status: 'ok',
      service: 'aeroguard-winter-backend',
      storageMode:
        process.env.STORAGE_MODE === 'local' || !process.env.DYNAMODB_TABLE
          ? 'local-file-single-table'
          : 'aws-dynamodb',
      cities: CITIES,
      profiles: Object.values(PROFILES),
      timestampIso: new Date().toISOString(),
    });
  }

  try {
    const params = event.queryStringParameters ?? {};
    const city = resolveCity({
      cityId: params.city,
      cityName: params.cityName,
      region: params.region,
      pinCode: params.pinCode,
      latitude: params.lat,
      longitude: params.lon,
      timezone: params.tz,
    });
    const profile = getProfileById(params.profile);
    const simulateStale = params.simulate === 'stale';
    const storage = getStorageAdapter();

    // Ensure cold-start Stale Demo mode has a baseline snapshot to fall back to
    if (simulateStale) {
      const existing = await storage.getLatestSnapshot(city.id);
      if (!existing) {
        try {
          const seed = await fetchOpenMeteoConditions(city);
          await storage.saveSnapshot({
            cityId: city.id,
            conditions: seed.conditions,
            hourly: scoreHourlySeries(seed.hourlyRaw, profile),
            savedAtIso: new Date().toISOString(),
            source: 'open-meteo-live',
          });
        } catch {
          // If upstream is also unreachable on cold start, getReliableTelemetry will handle error cleanly
        }
      }
    }

    const telemetry = await getReliableTelemetry(city, profile, storage, {
      simulateStale,
    });

    const pointEval = evaluatePointRisk(
      telemetry.conditions.pm25,
      telemetry.conditions.temperatureC,
      telemetry.conditions.humidityPct,
      telemetry.conditions.visibilityM,
      profile
    );

    const bestWindow = findBestOutdoorWindow(
      telemetry.hourly,
      city.timezone,
      profile
    );

    const { headline, advice } = buildGuidanceText(
      telemetry.conditions,
      pointEval.verdict,
      profile,
      bestWindow
    );

    const aiNote = await generateHealthNote(
      city,
      profile,
      telemetry.conditions,
      pointEval.verdict,
      bestWindow
    );

    const payload: DashboardResponse = {
      city,
      profile,
      conditions: telemetry.conditions,
      reliability: telemetry.reliability,
      assessment: {
        verdict: pointEval.verdict,
        headline,
        advice,
        aiAdvisorNote: aiNote.note,
        aiSource: aiNote.source,
        reasons: pointEval.reasons,
        bestWindow,
      },
      hourly: telemetry.hourly,
      generatedAtIso: new Date().toISOString(),
    };

    return jsonResponse(200, payload);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to compute dashboard telemetry';
    return jsonResponse(502, { error: message });
  }
}
