export type VulnerabilityProfileId =
  | 'elderly_heart'
  | 'asthma_respiratory'
  | 'general_commuter';

export type ConfidenceLevel = 'FRESH' | 'AGING' | 'STALE_FALLBACK';

export type ActionVerdict = 'SAFE' | 'CAUTION' | 'AVOID_OUTDOORS';

export type FogStatus = 'CLEAR' | 'HAZE_MIST' | 'MODERATE_FOG' | 'DENSE_FOG';

export interface CityConfig {
  id: string;
  name: string;
  region: string;
  pinCode: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface ProfileThresholds {
  id: VulnerabilityProfileId;
  label: string;
  description: string;
  pm25SafeMax: number;
  pm25CautionMax: number;
  coldWaveTempC: number;
  highHumidityPct: number;
  lowVisibilityM: number;
}

export interface CurrentConditions {
  pm25: number;
  pm10: number;
  usAqi: number;
  aqiCategory: string;
  temperatureC: number;
  humidityPct: number;
  visibilityM: number;
  windSpeedKmh: number;
  weatherCode: number;
  fogStatus: FogStatus;
  fogLabel: string;
  aqTimestampIso: string;
  weatherTimestampIso: string;
  readingTimestampIso: string;
}

export interface HourlyForecastPoint {
  timestampIso: string;
  localTimeLabel: string;
  localHour: number;
  pm25: number;
  pm10: number;
  usAqi: number;
  temperatureC: number;
  humidityPct: number;
  visibilityM: number;
  riskScore: number;
  verdict: ActionVerdict;
}

export interface BestOutdoorWindow {
  startIso: string;
  endIso: string;
  startLocalLabel: string;
  endLocalLabel: string;
  avgPm25: number;
  avgUsAqi: number;
  avgTempC: number;
  verdict: ActionVerdict;
  summary: string;
  isCurrentWindowOptimal: boolean;
}

export interface ReliabilityMetadata {
  confidence: ConfidenceLevel;
  badgeLabel: string;
  readingAgeMinutes: number;
  fallbackUsed: boolean;
  source: 'open-meteo-live' | 'dynamodb-snapshot' | 'simulated-spike';
  lastSyncedIso: string;
  stalenessWarning: string | null;
  checks: {
    aqTimestampIso: string | null;
    weatherTimestampIso: string | null;
    aqAgeMinutes: number | null;
    weatherAgeMinutes: number | null;
    upstreamHealthy: boolean;
  };
}

export interface RiskAssessment {
  verdict: ActionVerdict;
  headline: string;
  advice: string;
  aiAdvisorNote: string;
  aiSource: 'deterministic' | 'amazon-bedrock';
  reasons: string[];
  bestWindow: BestOutdoorWindow;
}

export interface DashboardResponse {
  city: CityConfig;
  profile: ProfileThresholds;
  conditions: CurrentConditions;
  reliability: ReliabilityMetadata;
  assessment: RiskAssessment;
  hourly: HourlyForecastPoint[];
  generatedAtIso: string;
}

export interface GeocodingResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  country_code?: string;
  admin1?: string;
  timezone?: string;
}

export interface AlertSubscription {
  subscriptionId: string;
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
  enabled: boolean;
  createdAtIso: string;
  lastAlertAtIso?: string;
}

export interface AlertLogEntry {
  alertId: string;
  cityId: string;
  cityName: string;
  profile: VulnerabilityProfileId;
  severity: 'SPIKE_ALERT' | 'COLD_WAVE_ALERT' | 'SIMULATED_DEMO';
  pm25: number;
  temperatureC: number;
  subject: string;
  message: string;
  snsMessageId: string;
  deliveryMode: 'aws-sns' | 'local-mock-sns';
  recipientCount: number;
  triggeredAtIso: string;
}

export interface SimulateSpikeResponse {
  status: string;
  simulatedMetrics: {
    pm25: number;
    temperatureC: number;
    humidityPct: number;
    visibilityM: number;
    verdict: ActionVerdict;
    reasons: string[];
  };
  matchedSubscriptions: number;
  alertLog: AlertLogEntry;
  pipelineTrace: string[];
}

export type AwsAlertRequestType = 'ALERT_SUBSCRIPTION' | 'DEMO_SPIKE';

export interface AwsAlertPayload {
  cityName: string;
  profile: VulnerabilityProfileId;
  pm25: number;
  email: string;
  type: AwsAlertRequestType;
}

export interface AwsAlertResponse {
  ok: boolean;
  id?: string;
  message?: string;
  snsMessageId?: string;
  error?: string;
  [key: string]: unknown;
}
