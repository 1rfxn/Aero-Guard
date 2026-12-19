import {
  AlertLogEntry,
  AlertSubscription,
  AwsAlertPayload,
  AwsAlertResponse,
  CityConfig,
  DashboardResponse,
  GeocodingResult,
  ProfileThresholds,
  SimulateSpikeResponse,
  VulnerabilityProfileId,
} from '@/types/aeroguard';
import {
  fetchDashboardDirectFromOpenMeteo,
  PRESET_PROFILES,
} from './openMeteoClient';

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  ''
)
  .trim()
  .replace(/\/$/, '');

export const AWS_ALERT_URL =
  process.env.NEXT_PUBLIC_AWS_ALERT_URL ||
  'https://z7j62uyz4i.execute-api.ap-south-1.amazonaws.com/alert';

export async function postAwsAlert(
  payload: AwsAlertPayload
): Promise<AwsAlertResponse> {
  const res = await fetch(AWS_ALERT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });

  let data: AwsAlertResponse;
  try {
    data = (await res.json()) as AwsAlertResponse;
  } catch {
    if (!res.ok) {
      throw new Error(`AWS alert request failed (${res.status})`);
    }
    throw new Error('Invalid JSON response from AWS alert endpoint.');
  }

  if (!res.ok || data.ok !== true) {
    throw new Error(
      data.error || data.message || `AWS alert request failed (${res.status})`
    );
  }

  return data;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  if (!API_BASE) {
    throw new Error('Backend API URL is not configured');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  });

  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchMeta(): Promise<{
  status: string;
  storageMode: string;
  cities: CityConfig[];
  profiles: ProfileThresholds[];
}> {
  if (!API_BASE) {
    return {
      status: 'ok',
      storageMode: 'open-meteo-direct',
      cities: [],
      profiles: Object.values(PRESET_PROFILES),
    };
  }
  return requestJson('/api/meta');
}

export async function searchCities(
  query: string,
  signal?: AbortSignal
): Promise<GeocodingResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name', trimmed);
  url.searchParams.set('count', '5');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');

  const res = await fetch(url.toString(), { signal });
  if (!res.ok) {
    throw new Error(`City search failed (${res.status})`);
  }

  const data = (await res.json()) as { results?: GeocodingResult[] };
  return data.results ?? [];
}

export async function fetchDashboard(
  city: CityConfig,
  profile: VulnerabilityProfileId,
  simulateStale = false
): Promise<DashboardResponse> {
  if (!API_BASE) {
    return fetchDashboardDirectFromOpenMeteo(city, profile, simulateStale);
  }

  const params = new URLSearchParams({
    city: city.id,
    cityName: city.name,
    region: city.region,
    pinCode: city.pinCode,
    lat: String(city.latitude),
    lon: String(city.longitude),
    tz: city.timezone,
    profile,
  });
  if (simulateStale) {
    params.set('simulate', 'stale');
  }

  try {
    return await requestJson(`/api/dashboard?${params.toString()}`);
  } catch {
    return fetchDashboardDirectFromOpenMeteo(city, profile, simulateStale);
  }
}

export async function fetchAlertsOverview(city?: string): Promise<{
  subscriptions: AlertSubscription[];
  logs: AlertLogEntry[];
}> {
  if (!API_BASE) {
    return { subscriptions: [], logs: [] };
  }
  const q = city ? `?city=${encodeURIComponent(city)}` : '';
  return requestJson(`/api/alerts/subscriptions${q}`);
}

export function createSubscription(payload: {
  cityId: string;
  cityName: string;
  region?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
  profile: VulnerabilityProfileId;
  pm25Threshold: number;
  coldWaveTempC: number;
  channel: 'email' | 'sms';
  target: string;
}): Promise<{
  subscription: AlertSubscription;
  snsRegistration: { mode: string; status: string };
}> {
  return requestJson('/api/alerts/subscribe', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteSubscription(subscriptionId: string): Promise<{
  deleted: boolean;
  subscriptionId: string;
}> {
  return requestJson(`/api/alerts/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    method: 'DELETE',
  });
}

export function triggerSimulateSpike(payload: {
  cityId: string;
  cityName: string;
  region?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
  profile: VulnerabilityProfileId;
  pm25?: number;
  temperatureC?: number;
}): Promise<SimulateSpikeResponse> {
  return requestJson('/api/simulate-spike', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
