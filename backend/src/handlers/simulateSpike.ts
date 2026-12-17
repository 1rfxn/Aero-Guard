import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { getProfileById, resolveCity } from '../config/cities.js';
import { NotificationService } from '../services/notificationService.js';
import { evaluatePointRisk } from '../services/riskEngine.js';
import { getStorageAdapter } from '../storage/storageAdapter.js';
import { jsonResponse, parseJsonBody } from './httpUtils.js';

interface SimulateSpikePayload {
  cityId?: string;
  cityName?: string;
  region?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
  profile?: string;
  pm25?: number;
  temperatureC?: number;
}

export async function handler(
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyStructuredResultV2> {
  if (event.requestContext?.http?.method === 'OPTIONS') {
    return jsonResponse(204, {});
  }

  try {
    const body = event.body ? parseJsonBody<SimulateSpikePayload>(event) : {};
    const city = resolveCity({
      cityId: body.cityId ?? event.queryStringParameters?.city,
      cityName: body.cityName,
      region: body.region,
      latitude: body.latitude,
      longitude: body.longitude,
      timezone: body.timezone,
    });
    const profile = getProfileById(
      body.profile ?? event.queryStringParameters?.profile
    );

    const simulatedPm25 = Number(body.pm25 ?? 218.5);
    const simulatedTempC = Number(body.temperatureC ?? 6.2);
    const simulatedHumidity = 91;
    const simulatedVisibilityM = 220;

    const storage = getStorageAdapter();
    const subscriptions = await storage.listSubscriptions(city.id);
    const breachedSubs = subscriptions.filter(
      (s) =>
        s.enabled &&
        (simulatedPm25 >= s.pm25Threshold || simulatedTempC <= s.coldWaveTempC)
    );

    const risk = evaluatePointRisk(
      simulatedPm25,
      simulatedTempC,
      simulatedHumidity,
      simulatedVisibilityM,
      profile
    );

    const subject = `[AeroGuard Winter DEMO ALERT] ${city.name}: Severe Smog & Cold-Wave Spike (PM2.5 ${simulatedPm25} µg/m³)`;
    const message = [
      `AeroGuard Winter Proactive Alert (Simulated Spike End-to-End Trace)`,
      `Location: ${city.name} (${city.region})`,
      `Profile: ${profile.label}`,
      `Simulated Reading: PM2.5 = ${simulatedPm25} µg/m³ | Temp = ${simulatedTempC}°C | Visibility = ${simulatedVisibilityM}m (Dense Fog)`,
      `Action Verdict: ${risk.verdict}`,
      `Matched Subscriptions: ${breachedSubs.length}`,
      `Guidance: Stay indoors, keep windows sealed, and delay outdoor commutes until particulate dispersion improves.`,
    ].join('\n');

    const notifier = new NotificationService();
    const alertLog = await notifier.dispatchAlert(storage, {
      city,
      profile: profile.id,
      severity: 'SIMULATED_DEMO',
      pm25: simulatedPm25,
      temperatureC: simulatedTempC,
      subject,
      message,
      recipientCount: Math.max(1, breachedSubs.length),
    });

    return jsonResponse(200, {
      status: 'simulated_spike_dispatched',
      simulatedMetrics: {
        pm25: simulatedPm25,
        temperatureC: simulatedTempC,
        humidityPct: simulatedHumidity,
        visibilityM: simulatedVisibilityM,
        verdict: risk.verdict,
        reasons: risk.reasons,
      },
      matchedSubscriptions: breachedSubs.length,
      alertLog,
      pipelineTrace: [
        '1. API Gateway HTTP API received POST /api/simulate-spike',
        `2. Lambda evaluated ${city.name} spike (${simulatedPm25} µg/m³, ${simulatedTempC}°C) -> ${risk.verdict}`,
        `3. DynamoDB queried GSI1 for ${city.name} subscriptions (${breachedSubs.length} matched) & wrote ALERTLOG#${alertLog.alertId}`,
        `4. Amazon SNS (${alertLog.deliveryMode}) published message ID ${alertLog.snsMessageId}`,
      ],
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to simulate smog spike';
    return jsonResponse(400, { error: message });
  }
}
