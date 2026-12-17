import { CityConfig, ProfileThresholds, VulnerabilityProfileId } from '../types.js';

export const CITIES: CityConfig[] = [
  {
    id: 'delhi',
    name: 'Delhi',
    region: 'NCR / North India',
    pinCode: '110001',
    latitude: 28.6139,
    longitude: 77.209,
    timezone: 'Asia/Kolkata',
  },
  {
    id: 'mumbai',
    name: 'Mumbai',
    region: 'Maharashtra',
    pinCode: '400001',
    latitude: 19.076,
    longitude: 72.8777,
    timezone: 'Asia/Kolkata',
  },
  {
    id: 'bangalore',
    name: 'Bangalore',
    region: 'Karnataka',
    pinCode: '560001',
    latitude: 12.9716,
    longitude: 77.5946,
    timezone: 'Asia/Kolkata',
  },
  {
    id: 'chennai',
    name: 'Chennai',
    region: 'Tamil Nadu',
    pinCode: '600001',
    latitude: 13.0827,
    longitude: 80.2707,
    timezone: 'Asia/Kolkata',
  },
  {
    id: 'kolkata',
    name: 'Kolkata',
    region: 'West Bengal',
    pinCode: '700001',
    latitude: 22.5726,
    longitude: 88.3639,
    timezone: 'Asia/Kolkata',
  },
  {
    id: 'gurugram',
    name: 'Gurugram',
    region: 'Haryana / NCR',
    pinCode: '122001',
    latitude: 28.4595,
    longitude: 77.0266,
    timezone: 'Asia/Kolkata',
  },
];

export const PROFILES: Record<VulnerabilityProfileId, ProfileThresholds> = {
  elderly_heart: {
    id: 'elderly_heart',
    label: 'Elderly / Heart',
    description: 'Older adults & cardiovascular sensitivity (strict cold-wave & fine particulate limits).',
    pm25SafeMax: 35,
    pm25CautionMax: 60,
    coldWaveTempC: 10,
    highHumidityPct: 82,
    lowVisibilityM: 1000,
  },
  asthma_respiratory: {
    id: 'asthma_respiratory',
    label: 'Asthma / Respiratory',
    description: 'Airway hyper-reactivity & winter cold-air bronchospasm protection.',
    pm25SafeMax: 25,
    pm25CautionMax: 50,
    coldWaveTempC: 12,
    highHumidityPct: 78,
    lowVisibilityM: 1200,
  },
  general_commuter: {
    id: 'general_commuter',
    label: 'General Commuter',
    description: 'Daily outdoor travel, visibility safety, and sustained smog exposure guard.',
    pm25SafeMax: 55,
    pm25CautionMax: 90,
    coldWaveTempC: 7,
    highHumidityPct: 88,
    lowVisibilityM: 800,
  },
};

export function getCityById(cityId?: string): CityConfig {
  const normalized = (cityId ?? 'delhi').trim().toLowerCase();
  return (
    CITIES.find(
      (c) => c.id === normalized || c.name.toLowerCase() === normalized || c.pinCode === normalized
    ) ?? CITIES[0]
  );
}

export interface DynamicCityInput {
  cityId?: string;
  cityName?: string;
  region?: string;
  pinCode?: string;
  latitude?: number | string;
  longitude?: number | string;
  timezone?: string;
}

function isValidTimeZone(tz?: string): string {
  if (!tz) return 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}

export function resolveCity(input: DynamicCityInput): CityConfig {
  const lat =
    input.latitude !== undefined && input.latitude !== ''
      ? Number(input.latitude)
      : Number.NaN;
  const lon =
    input.longitude !== undefined && input.longitude !== ''
      ? Number(input.longitude)
      : Number.NaN;

  if (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  ) {
    // Match preset if cityId matches a known preset with close coordinates
    if (input.cityId) {
      const preset = CITIES.find((c) => c.id === input.cityId?.trim().toLowerCase());
      if (
        preset &&
        Math.abs(preset.latitude - lat) < 0.05 &&
        Math.abs(preset.longitude - lon) < 0.05
      ) {
        return preset;
      }
    }

    const roundedLat = Number(lat.toFixed(4));
    const roundedLon = Number(lon.toFixed(4));
    const cleanId =
      input.cityId?.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_') ||
      `loc_${roundedLat.toFixed(3)}_${roundedLon.toFixed(3)}`;

    const cleanName =
      input.cityName?.trim() ||
      `Location (${roundedLat.toFixed(2)}, ${roundedLon.toFixed(2)})`;

    return {
      id: cleanId,
      name: cleanName,
      region: input.region?.trim() || `${roundedLat.toFixed(2)}°, ${roundedLon.toFixed(2)}°`,
      pinCode: input.pinCode?.trim() || 'GPS / Global',
      latitude: roundedLat,
      longitude: roundedLon,
      timezone: isValidTimeZone(input.timezone),
    };
  }

  return getCityById(input.cityId);
}

export function getProfileById(profileId?: string): ProfileThresholds {
  const normalized = (profileId ?? 'asthma_respiratory').trim().toLowerCase() as VulnerabilityProfileId;
  return PROFILES[normalized] ?? PROFILES.asthma_respiratory;
}
