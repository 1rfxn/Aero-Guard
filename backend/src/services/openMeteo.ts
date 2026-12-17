import {
  CityConfig,
  CurrentConditions,
  FogStatus,
  HourlyForecastPoint,
} from '../types.js';

interface OpenMeteoAirQualityResponse {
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
  current?: {
    time?: string;
    temperature_2m?: number | null;
    relative_humidity_2m?: number | null;
    weather_code?: number | null;
    visibility?: number | null;
    wind_speed_10m?: number | null;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    relative_humidity_2m?: Array<number | null>;
    visibility?: Array<number | null>;
    weather_code?: Array<number | null>;
  };
}

export interface OpenMeteoFetchResult {
  conditions: CurrentConditions;
  hourlyRaw: Array<Omit<HourlyForecastPoint, 'riskScore' | 'verdict'>>;
}

export function toUtcIso(rawTime: string | undefined): string | null {
  if (!rawTime) return null;
  const trimmed = rawTime.trim();
  const normalized = trimmed.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(trimmed)
    ? trimmed
    : `${trimmed}:00Z`.replace(/:00:00Z$/, ':00Z');
  const parsed = Date.parse(normalized);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

export function categorizeUsAqi(usAqi: number): string {
  if (usAqi <= 50) return 'Good';
  if (usAqi <= 100) return 'Moderate';
  if (usAqi <= 150) return 'Unhealthy for Sensitive Groups';
  if (usAqi <= 200) return 'Unhealthy';
  if (usAqi <= 300) return 'Very Unhealthy';
  return 'Hazardous';
}

export function classifyFogStatus(
  visibilityM: number,
  humidityPct: number,
  weatherCode: number
): { fogStatus: FogStatus; fogLabel: string } {
  // WMO weather codes 45 & 48 represent fog / depositing rime fog
  const isWmoFog = weatherCode === 45 || weatherCode === 48;

  if (visibilityM < 250 || (isWmoFog && visibilityM < 500)) {
    return { fogStatus: 'DENSE_FOG', fogLabel: 'Dense Fog (Severe Visibility Hazard)' };
  }
  if (visibilityM < 1000 || isWmoFog) {
    return { fogStatus: 'MODERATE_FOG', fogLabel: 'Moderate Fog (Traps Ground Smog)' };
  }
  if (visibilityM < 3000 || humidityPct >= 82) {
    return { fogStatus: 'HAZE_MIST', fogLabel: 'Winter Haze / Mist' };
  }
  return { fogStatus: 'CLEAR', fogLabel: 'Clear Visibility' };
}

export function formatLocalTimeLabel(isoString: string, timeZone: string): {
  label: string;
  hour: number;
} {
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

export async function fetchOpenMeteoConditions(
  city: CityConfig,
  nowMs: number = Date.now()
): Promise<OpenMeteoFetchResult> {
  const aqUrl = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
  aqUrl.searchParams.set('latitude', String(city.latitude));
  aqUrl.searchParams.set('longitude', String(city.longitude));
  aqUrl.searchParams.set('current', 'pm10,pm2_5,us_aqi');
  aqUrl.searchParams.set('hourly', 'pm10,pm2_5,us_aqi');
  aqUrl.searchParams.set('timezone', 'GMT');
  aqUrl.searchParams.set('forecast_days', '2');

  const weatherUrl = new URL('https://api.open-meteo.com/v1/forecast');
  weatherUrl.searchParams.set('latitude', String(city.latitude));
  weatherUrl.searchParams.set('longitude', String(city.longitude));
  weatherUrl.searchParams.set(
    'current',
    'temperature_2m,relative_humidity_2m,weather_code,visibility,wind_speed_10m'
  );
  weatherUrl.searchParams.set(
    'hourly',
    'temperature_2m,relative_humidity_2m,visibility,weather_code'
  );
  weatherUrl.searchParams.set('timezone', 'GMT');
  weatherUrl.searchParams.set('forecast_days', '2');

  const [aqRes, weatherRes] = await Promise.all([
    fetch(aqUrl.toString(), { signal: AbortSignal.timeout(7000) }),
    fetch(weatherUrl.toString(), { signal: AbortSignal.timeout(7000) }),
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
    throw new Error('Open-Meteo returned incomplete critical telemetry (PM2.5 or temperature missing)');
  }

  const aqTimestampIso = toUtcIso(aqData.current?.time);
  const weatherTimestampIso = toUtcIso(weatherData.current?.time);

  if (!aqTimestampIso || !weatherTimestampIso) {
    throw new Error('Open-Meteo returned unparseable reading timestamps');
  }

  // Use the older of the two timestamps as the effective reading timestamp so staleness is conservative.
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

  // Align hourly AQ and Weather series by timestamp for the next 24 hours from nowMs
  const weatherMap = new Map<
    string,
    { temp: number; humidity: number; visibility: number }
  >();
  const wTimes = weatherData.hourly?.time ?? [];
  for (let i = 0; i < wTimes.length; i++) {
    const iso = toUtcIso(wTimes[i]);
    if (!iso) continue;
    weatherMap.set(iso, {
      temp: weatherData.hourly?.temperature_2m?.[i] ?? conditions.temperatureC,
      humidity: weatherData.hourly?.relative_humidity_2m?.[i] ?? conditions.humidityPct,
      visibility: weatherData.hourly?.visibility?.[i] ?? conditions.visibilityM,
    });
  }

  const hourlyRaw: Array<Omit<HourlyForecastPoint, 'riskScore' | 'verdict'>> = [];
  const aqTimes = aqData.hourly?.time ?? [];
  const cutoffStart = nowMs - 30 * 60 * 1000;

  for (let i = 0; i < aqTimes.length && hourlyRaw.length < 24; i++) {
    const iso = toUtcIso(aqTimes[i]);
    if (!iso) continue;
    if (Date.parse(iso) < cutoffStart) continue;

    const hPm25 = aqData.hourly?.pm2_5?.[i];
    if (hPm25 === null || hPm25 === undefined || Number.isNaN(hPm25)) continue;

    const w = weatherMap.get(iso);
    const { label, hour } = formatLocalTimeLabel(iso, city.timezone);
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

  return { conditions, hourlyRaw };
}
