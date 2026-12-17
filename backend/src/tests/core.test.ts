import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { getCityById, getProfileById, resolveCity } from '../config/cities.js';
import {
  evaluatePointRisk,
  findBestOutdoorWindow,
  scoreHourlySeries,
} from '../services/riskEngine.js';
import {
  classifyConfidence,
  getReliableTelemetry,
} from '../services/stalenessGuard.js';
import { LocalFileStorage } from '../storage/storageAdapter.js';
import { CurrentConditions, HourlyForecastPoint } from '../types.js';

function makeConditions(timestampIso: string, pm25 = 42, tempC = 14): CurrentConditions {
  return {
    pm25,
    pm10: pm25 * 1.4,
    usAqi: 118,
    aqiCategory: 'Unhealthy for Sensitive Groups',
    temperatureC: tempC,
    humidityPct: 72,
    visibilityM: 2200,
    windSpeedKmh: 6.5,
    weatherCode: 2,
    fogStatus: 'HAZE_MIST',
    fogLabel: 'Winter Haze / Mist',
    aqTimestampIso: timestampIso,
    weatherTimestampIso: timestampIso,
    readingTimestampIso: timestampIso,
  };
}

function makeHourlyRaw(
  startMs: number,
  pm25Values: number[]
): Array<Omit<HourlyForecastPoint, 'riskScore' | 'verdict'>> {
  return pm25Values.map((pm25, idx) => {
    const iso = new Date(startMs + idx * 3600 * 1000).toISOString();
    return {
      timestampIso: iso,
      localTimeLabel: `${(10 + idx) % 12 || 12}:00`,
      localHour: (10 + idx) % 24,
      pm25,
      pm10: pm25 * 1.3,
      usAqi: Math.round(pm25 * 2.1),
      temperatureC: 16,
      humidityPct: 60,
      visibilityM: 4000,
    };
  });
}

describe('Staleness Guard & Confidence Classification', () => {
  it('classifies <30m as FRESH, 30-90m as AGING, >90m as STALE_FALLBACK', () => {
    assert.equal(classifyConfidence(10).confidence, 'FRESH');
    assert.equal(classifyConfidence(45).confidence, 'AGING');
    assert.equal(classifyConfidence(95).confidence, 'STALE_FALLBACK');
  });

  it('saves fresh live telemetry and falls back to DynamoDB/local snapshot when upstream fails', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aeroguard-test-'));
    const store = new LocalFileStorage(path.join(tmpDir, 'store.json'));
    const city = getCityById('delhi');
    const profile = getProfileById('asthma_respiratory');
    const nowMs = Date.parse('2026-12-17T10:00:00.000Z');
    const freshIso = new Date(nowMs - 10 * 60 * 1000).toISOString();

    const liveRes = await getReliableTelemetry(city, profile, store, {
      nowMs,
      fetcher: async () => ({
        conditions: makeConditions(freshIso, 110, 9.5),
        hourlyRaw: makeHourlyRaw(nowMs, [110, 90, 40, 22, 20, 60]),
      }),
    });

    assert.equal(liveRes.reliability.confidence, 'FRESH');
    assert.equal(liveRes.reliability.fallbackUsed, false);

    // Now simulate upstream failure 40 minutes later -> must return cached snapshot with STALE_FALLBACK warning
    const laterMs = nowMs + 40 * 60 * 1000;
    const fallbackRes = await getReliableTelemetry(city, profile, store, {
      nowMs: laterMs,
      fetcher: async () => {
        throw new Error('Open-Meteo timeout');
      },
    });

    assert.equal(fallbackRes.reliability.confidence, 'STALE_FALLBACK');
    assert.equal(fallbackRes.reliability.fallbackUsed, true);
    assert.equal(fallbackRes.reliability.source, 'dynamodb-snapshot');
    assert.equal(fallbackRes.conditions.pm25, 110);
    assert.ok(fallbackRes.reliability.stalenessWarning?.includes('last saved DynamoDB snapshot'));
  });
});

describe('Risk Engine & Best Outdoor Window Finder', () => {
  it('computes SAFE, CAUTION, and AVOID_OUTDOORS accurately for Asthma profile', () => {
    const asthma = getProfileById('asthma_respiratory');

    assert.equal(evaluatePointRisk(18, 19, 55, 5000, asthma).verdict, 'SAFE');
    assert.equal(evaluatePointRisk(35, 18, 60, 3000, asthma).verdict, 'CAUTION');
    assert.equal(evaluatePointRisk(135, 8, 88, 300, asthma).verdict, 'AVOID_OUTDOORS');
  });

  it('picks the lowest-risk 2-hour daytime outdoor window', () => {
    const asthma = getProfileById('asthma_respiratory');
    const startMs = Date.parse('2026-12-17T04:30:00.000Z'); // 10:00 AM IST
    const raw = makeHourlyRaw(startMs, [120, 95, 22, 20, 85, 130]);
    const scored = scoreHourlySeries(raw, asthma);
    const best = findBestOutdoorWindow(scored, 'Asia/Kolkata', asthma);

    assert.equal(best.avgPm25, 21);
    assert.equal(best.verdict, 'SAFE');
    assert.equal(best.isCurrentWindowOptimal, false);
  });
});

describe('Dynamic City Resolution & Custom Subscriptions', () => {
  it('resolves any worldwide city coordinates and falls back safely on invalid timezones', () => {
    const london = resolveCity({
      cityId: 'london_51.507_-0.128',
      cityName: 'London',
      region: 'England, United Kingdom',
      latitude: 51.5074,
      longitude: -0.1278,
      timezone: 'Europe/London',
    });
    assert.equal(london.name, 'London');
    assert.equal(london.latitude, 51.5074);
    assert.equal(london.longitude, -0.1278);
    assert.equal(london.timezone, 'Europe/London');

    const badTz = resolveCity({
      cityName: 'Custom Spot',
      latitude: 35.6762,
      longitude: 139.6503,
      timezone: 'Invalid/Zone',
    });
    assert.equal(badTz.timezone, 'UTC');
    assert.equal(badTz.id, 'loc_35.676_139.650');
  });

  it('persists latitude and longitude on custom city subscriptions', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aeroguard-sub-'));
    const store = new LocalFileStorage(path.join(tmpDir, 'store.json'));

    await store.saveSubscription({
      subscriptionId: 'sub123',
      cityId: 'loc_26.912_75.787',
      cityName: 'Jaipur',
      region: 'Rajasthan, India',
      latitude: 26.9124,
      longitude: 75.7873,
      timezone: 'Asia/Kolkata',
      profile: 'elderly_heart',
      pm25Threshold: 55,
      coldWaveTempC: 9,
      channel: 'email',
      target: 'caregiver@example.com',
      enabled: true,
      createdAtIso: '2026-12-17T10:00:00.000Z',
    });

    const subs = await store.listSubscriptions('loc_26.912_75.787');
    assert.equal(subs.length, 1);
    assert.equal(subs[0].cityName, 'Jaipur');
    assert.equal(subs[0].latitude, 26.9124);
    assert.equal(subs[0].longitude, 75.7873);
  });
});
