'use client';

import { useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Mail,
  MessageSquare,
  Radio,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  AlertLogEntry,
  AlertSubscription,
  CityConfig,
  ProfileThresholds,
  SimulateSpikeResponse,
  VulnerabilityProfileId,
} from '@/types/aeroguard';
import { createSubscription, deleteSubscription } from '@/lib/api';

interface AlertsPanelProps {
  cities: CityConfig[];
  profiles: ProfileThresholds[];
  selectedCity: CityConfig;
  selectedProfileId: VulnerabilityProfileId;
  subscriptions: AlertSubscription[];
  alertLogs: AlertLogEntry[];
  lastSpikeTrace: SimulateSpikeResponse | null;
  onRefreshAlerts: () => Promise<void>;
}

export function AlertsPanel({
  cities,
  profiles,
  selectedCity,
  selectedProfileId,
  subscriptions,
  alertLogs,
  lastSpikeTrace,
  onRefreshAlerts,
}: AlertsPanelProps) {
  const [cityId, setCityId] = useState(selectedCity.id);
  const [profile, setProfile] = useState<VulnerabilityProfileId>(selectedProfileId);

  useEffect(() => {
    setCityId(selectedCity.id);
  }, [selectedCity.id]);

  useEffect(() => {
    setProfile(selectedProfileId);
  }, [selectedProfileId]);

  const availableCities = cities.some((c) => c.id === selectedCity.id)
    ? cities
    : [selectedCity, ...cities];
  const chosenCity =
    availableCities.find((c) => c.id === cityId) ?? selectedCity;
  const [pm25Threshold, setPm25Threshold] = useState(60);
  const [coldWaveTempC, setColdWaveTempC] = useState(10);
  const [channel, setChannel] = useState<'email' | 'sms'>('email');
  const [target, setTarget] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await createSubscription({
        cityId: chosenCity.id,
        cityName: chosenCity.name,
        region: chosenCity.region,
        latitude: chosenCity.latitude,
        longitude: chosenCity.longitude,
        timezone: chosenCity.timezone,
        profile,
        pm25Threshold,
        coldWaveTempC,
        channel,
        target,
      });
      setTarget('');
      setFeedback({
        type: 'success',
        text: `Alert saved to DynamoDB (${res.subscription.subscriptionId}) via ${res.snsRegistration.mode} (${res.snsRegistration.status}).`,
      });
      await onRefreshAlerts();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create subscription.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteSubscription(id);
      await onRefreshAlerts();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to remove subscription.',
      });
    }
  }

  return (
    <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Subscription Form */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 lg:col-span-5">
        <div className="flex items-center gap-2.5">
          <BellRing className="h-5 w-5 text-sky-400" />
          <h3 className="text-lg font-semibold text-white">
            Proactive AWS Alert Subscriptions
          </h3>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          EventBridge polls Open-Meteo every 30 minutes and dispatches Amazon SNS alerts
          when your thresholds are breached.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                City
              </label>
              <select
                value={cityId}
                onChange={(e) => setCityId(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                {availableCities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.region})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Profile
              </label>
              <select
                value={profile}
                onChange={(e) =>
                  setProfile(e.target.value as VulnerabilityProfileId)
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                PM2.5 Spike Threshold (µg/m³)
              </label>
              <input
                type="number"
                min={10}
                max={500}
                value={pm25Threshold}
                onChange={(e) => setPm25Threshold(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Cold-Wave Threshold (°C)
              </label>
              <input
                type="number"
                min={-15}
                max={30}
                step={0.5}
                value={coldWaveTempC}
                onChange={(e) => setColdWaveTempC(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Channel
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as 'email' | 'sms')}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                <option value="email">Email</option>
                <option value="sms">SMS</option>
              </select>
            </div>

            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                {channel === 'email' ? 'Email Address' : 'Phone (E.164)'}
              </label>
              <input
                type={channel === 'email' ? 'email' : 'tel'}
                required
                placeholder={
                  channel === 'email' ? 'parent@example.com' : '+919876543210'
                }
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
          >
            {submitting ? 'Saving to DynamoDB & SNS...' : 'Enable Proactive Alerts'}
          </button>

          {feedback && (
            <p
              className={`rounded-xl border px-3 py-2 text-xs ${
                feedback.type === 'success'
                  ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                  : 'border-rose-500/40 bg-rose-950/40 text-rose-300'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </form>
      </div>

      {/* Subscriptions + Alert Dispatch Log */}
      <div className="space-y-6 lg:col-span-7">
        {lastSpikeTrace && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-rose-300">
              <Zap className="h-4 w-4 text-rose-400" />
              End-to-End Spike Simulation Trace Complete
            </div>
            <ul className="mt-2.5 space-y-1.5 text-xs text-slate-200">
              {lastSpikeTrace.pipelineTrace.map((step) => (
                <li key={step} className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
          <h4 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Active Subscriptions ({subscriptions.length})
          </h4>
          {subscriptions.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No alert rules saved yet. Add one on the left to test EventBridge + SNS
              filtering.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {subscriptions.map((sub) => (
                <div
                  key={sub.subscriptionId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-white">
                      {sub.channel === 'email' ? (
                        <Mail className="h-3.5 w-3.5 text-sky-400" />
                      ) : (
                        <MessageSquare className="h-3.5 w-3.5 text-sky-400" />
                      )}
                      <span className="truncate">{sub.target}</span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                        {sub.cityName}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Trigger if PM2.5 ≥ {sub.pm25Threshold} µg/m³ or Temp ≤{' '}
                      {sub.coldWaveTempC}°C
                      {Number.isFinite(sub.latitude) && Number.isFinite(sub.longitude)
                        ? ` · (${sub.latitude.toFixed(2)}, ${sub.longitude.toFixed(2)})`
                        : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDelete(sub.subscriptionId)}
                    aria-label={`Remove subscription ${sub.subscriptionId}`}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-emerald-400" />
            <h4 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              Recent SNS Alert Dispatch Log ({alertLogs.length})
            </h4>
          </div>

          {alertLogs.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No dispatches yet. Click &ldquo;Simulate Smog Spike&rdquo; in the top bar
              to trigger an end-to-end Lambda → DynamoDB → SNS demo alert.
            </p>
          ) : (
            <div className="mt-3 max-h-64 space-y-2.5 overflow-y-auto pr-1">
              {alertLogs.map((log) => (
                <div
                  key={log.alertId}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">{log.subject}</span>
                    <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                      {log.deliveryMode} · {log.snsMessageId}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-400">
                    {log.cityName} · PM2.5 {log.pm25} µg/m³ · {log.temperatureC}°C ·{' '}
                    {new Date(log.triggeredAtIso).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
