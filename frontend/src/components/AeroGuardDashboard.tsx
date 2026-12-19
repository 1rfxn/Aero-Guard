'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Shield, ShieldAlert, User } from 'lucide-react';
import {
  fetchAlertsOverview,
  fetchDashboard,
  fetchMeta,
  postAwsAlert,
} from '@/lib/api';
import {
  AlertLogEntry,
  AlertSubscription,
  AwsAlertResponse,
  CityConfig,
  DashboardResponse,
  ProfileThresholds,
  VulnerabilityProfileId,
} from '@/types/aeroguard';
import { AlertsPanel } from './AlertsPanel';
import { CitySearchControl } from './CitySelectorBar';
import { ClearAirChart } from './ClearAirChart';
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
  const [geoError, setGeoError] = useState<string | null>(null);

  const [userEmail, setUserEmail] = useState<string>('');
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [subscriptions, setSubscriptions] = useState<AlertSubscription[]>([]);
  const [alertLogs, setAlertLogs] = useState<AlertLogEntry[]>([]);

  const [syntheticSpikeActive, setSyntheticSpikeActive] = useState<boolean>(false);
  const [demoFeedback, setDemoFeedback] = useState<{
    status: 'idle' | 'success' | 'error';
    recordId?: string;
    message?: string;
    cityName?: string;
  }>({ status: 'idle' });

  const [loading, setLoading] = useState<boolean>(true);
  const [simulatingSpike, setSimulatingSpike] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    try {
      const res = await fetchAlertsOverview();
      setSubscriptions(res.subscriptions);
      setAlertLogs(res.logs);
    } catch {
      // Optional local backend history; live AWS POST works independently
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

  function handleSubscriptionCreated(
    subscription: AlertSubscription,
    _awsRes: AwsAlertResponse
  ) {
    setSubscriptions((prev) => [
      subscription,
      ...prev.filter((s) => s.subscriptionId !== subscription.subscriptionId),
    ]);
  }

  function handleRemoveLocalSubscription(id: string) {
    setSubscriptions((prev) => prev.filter((s) => s.subscriptionId !== id));
  }

  async function handleSimulateSpike() {
    setSimulatingSpike(true);
    setDemoFeedback({ status: 'idle' });
    try {
      const awsRes = await postAwsAlert({
        cityName: selectedCity.name,
        profile: selectedProfile,
        pm25: 245,
        email: userEmail.trim() || '',
        type: 'DEMO_SPIKE',
      });

      const recordId = awsRes.id ?? `alert-${Date.now().toString(36)}`;
      setSyntheticSpikeActive(true);
      setDemoFeedback({
        status: 'success',
        recordId,
        cityName: selectedCity.name,
      });

      const newLog: AlertLogEntry = {
        alertId: recordId,
        cityId: selectedCity.id,
        cityName: selectedCity.name,
        profile: selectedProfile,
        severity: 'SIMULATED_DEMO',
        pm25: 245,
        temperatureC: dashboard?.conditions.temperatureC ?? 8.5,
        subject: `TEST EVENT · Synthetic Spike (${selectedCity.name})`,
        message: awsRes.message ?? 'Synthetic smog spike dispatched via AWS SNS',
        snsMessageId: awsRes.snsMessageId ?? recordId,
        deliveryMode: 'aws-sns',
        recipientCount: 1,
        triggeredAtIso: new Date().toISOString(),
      };
      setAlertLogs((prev) => [newLog, ...prev]);
    } catch (err) {
      setDemoFeedback({
        status: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Failed to dispatch synthetic spike to AWS.',
      });
    } finally {
      setSimulatingSpike(false);
    }
  }

  const isPresetActive = cities.some((c) => c.id === selectedCity.id);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Top Navigation Bar */}
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          {/* Left: Clean Brand Wordmark */}
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
              <Shield className="h-4 w-4 text-[#0F4C81]" />
            </div>
            <div>
              <h1 className="text-base font-semibold leading-tight tracking-tight text-[#0F172A]">
                AeroGuard
              </h1>
              <p className="text-xs text-[#64748B]">
                Winter Air &amp; Health Monitor
              </p>
            </div>
          </div>

          {/* Center/Right: City Search + Use My Location + Profile Selector */}
          <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center lg:justify-end">
            <CitySearchControl
              onSelectCity={(city) => setSelectedCity(city)}
              onGeoError={setGeoError}
            />

            <label className="inline-flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-sm text-[#0F172A] focus-within:border-[#0F4C81]">
              <User className="h-3.5 w-3.5 shrink-0 text-[#0F4C81]" />
              <select
                aria-label="Select Vulnerability Profile"
                value={selectedProfile}
                onChange={(e) =>
                  setSelectedProfile(e.target.value as VulnerabilityProfileId)
                }
                className="bg-transparent text-xs font-medium text-[#0F172A] focus:outline-none"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
        {/* Preset Strip & Utility Controls */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium text-[#64748B]">
              Quick Select:
            </span>
            {cities.map((city) => {
              const active = city.id === selectedCity.id;
              return (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => {
                    setGeoError(null);
                    setSelectedCity(city);
                  }}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? 'border-[#0F4C81] bg-[#0F4C81] text-white'
                      : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
                  }`}
                >
                  {city.name}
                </button>
              );
            })}
            {!isPresetActive && (
              <span className="rounded-md border border-[#0F4C81] bg-[#0F4C81] px-2.5 py-1 text-xs font-medium tabular-nums text-white">
                {selectedCity.name} ({selectedCity.latitude.toFixed(2)}°,{' '}
                {selectedCity.longitude.toFixed(2)}°)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSimulateStale((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                simulateStale
                  ? 'border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]'
                  : 'border-[#E2E8F0] bg-white text-[#475569] hover:text-[#0F172A]'
              }`}
              title="Verify fallback behavior when upstream API readings are stale"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {simulateStale ? 'Stale Check: Active' : 'Test Stale Guard'}
            </button>

            <button
              type="button"
              onClick={() =>
                loadDashboard(selectedCity, selectedProfile, simulateStale)
              }
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#475569] transition hover:text-[#0F172A] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {geoError && (
          <div className="mb-4 rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-3.5 py-2 text-xs text-[#B45309]">
            {geoError}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-xs text-[#B91C1C]"
          >
            <strong>Telemetry Notice:</strong> {error}. Please check your network
            connection or click Refresh.
          </div>
        )}

        {loading && !dashboard ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-8">
              <div className="h-52 animate-pulse rounded-lg border border-[#E2E8F0] bg-white" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="h-28 animate-pulse rounded-lg border border-[#E2E8F0] bg-white" />
                <div className="h-28 animate-pulse rounded-lg border border-[#E2E8F0] bg-white" />
                <div className="h-28 animate-pulse rounded-lg border border-[#E2E8F0] bg-white" />
                <div className="h-28 animate-pulse rounded-lg border border-[#E2E8F0] bg-white" />
              </div>
              <div className="h-72 animate-pulse rounded-lg border border-[#E2E8F0] bg-white" />
            </div>
            <div className="h-[520px] animate-pulse rounded-lg border border-[#E2E8F0] bg-white lg:col-span-4" />
          </div>
        ) : (
          dashboard && (
            <main className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              {/* Left Column (~65% width) */}
              <div className="space-y-5 lg:col-span-8">
                <VerdictBanner
                  assessment={dashboard.assessment}
                  reliability={dashboard.reliability}
                  readingTimestampIso={dashboard.conditions.readingTimestampIso}
                  cityName={dashboard.city.name}
                  region={dashboard.city.region}
                  refreshing={loading}
                  onRefresh={() => {
                    if (simulateStale) {
                      setSimulateStale(false);
                    } else {
                      loadDashboard(selectedCity, selectedProfile, false);
                    }
                  }}
                  syntheticSpikeActive={syntheticSpikeActive}
                  onDismissSpikeTrace={() => setSyntheticSpikeActive(false)}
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
              </div>

              {/* Right Column (~35% width) */}
              <div className="lg:col-span-4">
                <AlertsPanel
                  cities={cities}
                  profiles={profiles}
                  selectedCity={selectedCity}
                  selectedProfileId={selectedProfile}
                  userEmail={userEmail}
                  onUserEmailChange={setUserEmail}
                  subscriptions={subscriptions}
                  alertLogs={alertLogs}
                  onSubscriptionCreated={handleSubscriptionCreated}
                  onRemoveLocalSubscription={handleRemoveLocalSubscription}
                  demoFeedback={demoFeedback}
                  simulatingSpike={simulatingSpike}
                  onSimulateSpike={handleSimulateSpike}
                />
              </div>
            </main>
          )
        )}

        {/* Subtle Footer */}
        <footer className="mt-8 border-t border-[#E2E8F0] pt-4 text-center text-xs text-[#64748B]">
          Data source: Open-Meteo / CAMS Global Atmospheric Data · Backend
          Monitoring: AWS Serverless
        </footer>
      </div>
    </div>
  );
}
