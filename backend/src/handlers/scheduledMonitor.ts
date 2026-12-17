import type { ScheduledEvent } from 'aws-lambda';
import { CITIES, getProfileById, resolveCity } from '../config/cities.js';
import { NotificationService } from '../services/notificationService.js';
import { scoreHourlySeries } from '../services/riskEngine.js';
import { getReliableTelemetry } from '../services/stalenessGuard.js';
import { getStorageAdapter } from '../storage/storageAdapter.js';
import { CityConfig } from '../types.js';

const ALERT_COOLDOWN_MS = 2 * 60 * 60 * 1000;

export interface MonitorSummary {
  checkedCities: number;
  evaluatedSubscriptions: number;
  alertsDispatched: number;
  errors: string[];
}

export async function handler(_event?: ScheduledEvent): Promise<MonitorSummary> {
  const storage = getStorageAdapter();
  const notifier = new NotificationService();
  const nowMs = Date.now();

  let alertsDispatched = 0;
  let evaluatedSubscriptions = 0;
  const errors: string[] = [];

  // Combine preset cities with any custom searched/geolocated cities from active subscriptions
  const cityMap = new Map<string, CityConfig>(CITIES.map((c) => [c.id, c]));
  const allSubs = await storage.listSubscriptions();
  for (const sub of allSubs) {
    if (!sub.enabled || cityMap.has(sub.cityId)) continue;
    if (Number.isFinite(sub.latitude) && Number.isFinite(sub.longitude)) {
      cityMap.set(
        sub.cityId,
        resolveCity({
          cityId: sub.cityId,
          cityName: sub.cityName,
          region: sub.region,
          latitude: sub.latitude,
          longitude: sub.longitude,
          timezone: sub.timezone,
        })
      );
    }
  }
  const monitoredCities = Array.from(cityMap.values());

  for (const city of monitoredCities) {
    try {
      const defaultProfile = getProfileById('asthma_respiratory');
      const telemetry = await getReliableTelemetry(city, defaultProfile, storage, {
        nowMs,
      });

      // Only trigger proactive alerts on fresh or aging live readings (never repeat alerts on stale fallback data)
      if (telemetry.reliability.fallbackUsed) {
        continue;
      }

      const subs = await storage.listSubscriptions(city.id);
      for (const sub of subs) {
        if (!sub.enabled) continue;
        evaluatedSubscriptions++;

        if (sub.lastAlertAtIso) {
          const elapsed = nowMs - Date.parse(sub.lastAlertAtIso);
          if (elapsed < ALERT_COOLDOWN_MS) continue;
        }

        const pm25Breached = telemetry.conditions.pm25 >= sub.pm25Threshold;
        const coldBreached = telemetry.conditions.temperatureC <= sub.coldWaveTempC;

        if (!pm25Breached && !coldBreached) continue;

        const profile = getProfileById(sub.profile);
        const severity = pm25Breached ? 'SPIKE_ALERT' : 'COLD_WAVE_ALERT';
        const triggerReason = pm25Breached
          ? `PM2.5 reached ${telemetry.conditions.pm25} µg/m³ (threshold ${sub.pm25Threshold} µg/m³)`
          : `Temperature dropped to ${telemetry.conditions.temperatureC}°C (threshold ≤ ${sub.coldWaveTempC}°C)`;

        const reScored = scoreHourlySeries(telemetry.hourly, profile);
        const minForecastPm25 =
          reScored.length > 0
            ? Math.min(...reScored.map((p) => p.pm25))
            : telemetry.conditions.pm25;

        await notifier.dispatchAlert(storage, {
          city,
          profile: sub.profile,
          severity,
          pm25: telemetry.conditions.pm25,
          temperatureC: telemetry.conditions.temperatureC,
          subject: `[AeroGuard Winter] ${city.name} Alert: ${triggerReason}`,
          message: [
            `AeroGuard Winter Alert for ${city.name} (${profile.label})`,
            `Trigger: ${triggerReason}`,
            `Current Conditions: PM2.5 ${telemetry.conditions.pm25} µg/m³, Temp ${telemetry.conditions.temperatureC}°C, ${telemetry.conditions.fogLabel}`,
            `Next 24h lowest PM2.5 forecast: ${minForecastPm25} µg/m³.`,
            `Recommendation: Limit outdoor exposure and use an N95 mask if commuting.`,
          ].join('\n'),
          recipientCount: 1,
        });

        await storage.markSubscriptionAlerted(sub.subscriptionId, new Date(nowMs).toISOString());
        alertsDispatched++;
      }
    } catch (err) {
      errors.push(`${city.id}: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  }

  console.info('ScheduledMonitor completed', {
    checkedCities: monitoredCities.length,
    evaluatedSubscriptions,
    alertsDispatched,
    errors,
  });

  return {
    checkedCities: monitoredCities.length,
    evaluatedSubscriptions,
    alertsDispatched,
    errors,
  };
}
