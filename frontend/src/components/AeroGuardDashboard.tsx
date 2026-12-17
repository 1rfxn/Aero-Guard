'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  MapPin,
  RefreshCw,
  Shield,
  ShieldAlert,
  UserCheck,
  Zap,
} from 'lucide-react';
import {
  fetchAlertsOverview,
  fetchDashboard,
  fetchMeta,
  triggerSimulateSpike,
} from '@/lib/api';
import {
  AlertLogEntry,
  AlertSubscription,
  CityConfig,
  DashboardResponse,
  ProfileThresholds,
  SimulateSpikeResponse,
  VulnerabilityProfileId,
} from '@/types/aeroguard';
import { AlertsPanel } from './AlertsPanel';
import { CitySelectorBar } from './CitySelectorBar';
import { ClearAirChart } from './ClearAirChart';
import { ConfidenceBadge } from './ConfidenceBadge';
import { MetricsGrid } from './MetricsGrid';
import { VerdictBanner } from './VerdictBanner';

const FALLBACK_CITIES: CityConfig[] = [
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

const FALLBACK_PROFILES: ProfileThresholds[] = [
  {
    id: 'elderly_heart',
    label: 'Elderly / Heart',
    description: 'Older adults & cardiovascular sensitivity',
    pm25SafeMax: 35,
    pm25CautionMax: 60,
    coldWaveTempC: 10,
    highHumidityPct: 82,
    lowVisibilityM: 1000,
  },
  {
    id: 'asthma_respiratory',
    label: 'Asthma / Respiratory',
    description: 'Airway hyper-reactivity protection',
    pm25SafeMax: 25,
    pm25CautionMax: 50,
    coldWaveTempC: 12,
    highHumidityPct: 78,
    lowVisibilityM: 1200,
  },
  {
    id: 'general_commuter',
    label: 'General Commuter',
    description: 'Daily outdoor travel & visibility safety',
    pm25SafeMax: 55,
    pm25CautionMax: 90,
    coldWaveTempC: 7,
    highHumidityPct: 88,
    lowVisibilityM: 800,
  },
];

export function AeroGuardDashboard() {
  const [cities, setCities] = useState<CityConfig[]>(FALLBACK_CITIES);
  const [profiles, setProfiles] = useState<ProfileThresholds[]>(FALLBACK_PROFILES);
  const [selectedCity, setSelectedCity] = useState<CityConfig>(FALLBACK_CITIES[0]);
  const [selectedProfile, setSelectedProfile] =
    useState<VulnerabilityProfileId>('asthma_respiratory');
  const [simulateStale, setSimulateStale] = useState<boolean>(false);

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [subscriptions, setSubscriptions] = useState<AlertSubscription[]>([]);
  const [alertLogs, setAlertLogs] = useState<AlertLogEntry[]>([]);
  const [lastSpikeTrace, setLastSpikeTrace] = useState<SimulateSpikeResponse | null>(
    null
  );

  const [loading, setLoading] = useState<boolean>(true);
  const [simulatingSpike, setSimulatingSpike] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    try {
      const res = await fetchAlertsOverview();
      setSubscriptions(res.subscriptions);
      setAlertLogs(res.logs);
    } catch {
      // Handled by main dashboard error banner if backend is unreachable
    }
  }, []);

  const loadDashboard = useCallback(
    async (city: CityConfig, profile: VulnerabilityProfileId, staleMode: boolean) => {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchDashboard(city, profile, staleMode);
        setDashboard(data);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to reach AeroGuard backend API.'
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchMeta()
      .then((meta) => {
        if (meta.cities?.length) setCities(meta.cities);
        if (meta.profiles?.length) setProfiles(meta.profiles);
      })
      .catch(() => {
        // Fallback lists remain active if meta call fails
      });
    loadAlerts();
  }, [loadAlerts]);

  useEffect(() => {
    loadDashboard(selectedCity, selectedProfile, simulateStale);
  }, [selectedCity, selectedProfile, simulateStale, loadDashboard]);

  async function handleSimulateSpike() {
    setSimulatingSpike(true);
    setError(null);
    try {
      const res = await triggerSimulateSpike({
        cityId: selectedCity.id,
        cityName: selectedCity.name,
        region: selectedCity.region,
        latitude: selectedCity.latitude,
        longitude: selectedCity.longitude,
        timezone: selectedCity.timezone,
        profile: selectedProfile,
      });
      setLastSpikeTrace(res);
      await loadAlerts();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to trigger spike simulation.'
      );
    } finally {
      setSimulatingSpike(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Top Bar */}
      <header className="mb-6 flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-lg lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500/15 ring-1 ring-sky-400/40">
            <Shield className="h-6 w-6 text-sky-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-white">
                AeroGuard Winter
              </h1>
              <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
                AWS Serverless MVP
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Reliability-first winter air quality, fog & cold-wave companion
            </p>
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200">
            <MapPin className="h-4 w-4 text-sky-400" />
            <span className="font-medium text-white">{selectedCity.name}</span>
          </div>

          <label className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200">
            <UserCheck className="h-4 w-4 text-sky-400" />
            <select
              aria-label="Select Vulnerability Profile"
              value={selectedProfile}
              onChange={(e) =>
                setSelectedProfile(e.target.value as VulnerabilityProfileId)
              }
              className="bg-transparent text-sm font-medium text-white focus:outline-none"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id} className="bg-slate-950">
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => setSimulateStale((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              simulateStale
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600'
            }`}
            title="Toggle Staleness Guard fallback demo"
          >
            <ShieldAlert className="h-4 w-4" />
            {simulateStale ? 'Stale Demo: ON' : 'Test Stale Guard'}
          </button>

          <button
            type="button"
            onClick={() =>
              loadDashboard(selectedCity, selectedProfile, simulateStale)
            }
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-600 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleSimulateSpike}
            disabled={simulatingSpike}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-400 disabled:opacity-50"
          >
            <Zap className="h-4 w-4" />
            {simulatingSpike ? 'Simulating...' : 'Simulate Smog Spike'}
          </button>
        </div>
      </header>

      <CitySelectorBar
        presets={cities}
        selectedCity={selectedCity}
        onSelectCity={setSelectedCity}
      />

      {error && (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-sm text-rose-200"
        >
          <strong>Connection Notice:</strong> {error}. Make sure the backend API is
          running (`npm run dev` inside `/backend`).
        </div>
      )}

      {loading && !dashboard ? (
        <div className="space-y-4">
          <div className="h-44 animate-pulse rounded-2xl bg-slate-900" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="h-32 animate-pulse rounded-2xl bg-slate-900" />
            <div className="h-32 animate-pulse rounded-2xl bg-slate-900" />
            <div className="h-32 animate-pulse rounded-2xl bg-slate-900" />
            <div className="h-32 animate-pulse rounded-2xl bg-slate-900" />
          </div>
        </div>
      ) : (
        dashboard && (
          <main className="space-y-6">
            <ConfidenceBadge reliability={dashboard.reliability} />

            <VerdictBanner
              assessment={dashboard.assessment}
              cityName={dashboard.city.name}
            />

            <MetricsGrid
              conditions={dashboard.conditions}
              profile={dashboard.profile}
            />

            <ClearAirChart
              hourly={dashboard.hourly}
              bestWindow={dashboard.assessment.bestWindow}
              profile={dashboard.profile}
            />

            <AlertsPanel
              cities={cities}
              profiles={profiles}
              selectedCity={selectedCity}
              selectedProfileId={selectedProfile}
              subscriptions={subscriptions}
              alertLogs={alertLogs}
              lastSpikeTrace={lastSpikeTrace}
              onRefreshAlerts={loadAlerts}
            />
          </main>
        )
      )}

      <footer className="mt-10 border-t border-slate-800/80 pt-5 text-center text-xs text-slate-500">
        AeroGuard Winter · Built for WeMakeDevs x AWS Winter Hacks · Telemetry by
        Open-Meteo · Serverless AWS Architecture (Lambda, API Gateway, DynamoDB,
        EventBridge, SNS)
      </footer>
    </div>
  );
}
