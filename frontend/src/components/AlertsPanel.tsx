'use client';

import { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  FlaskConical,
  Mail,
  MessageSquare,
  Trash2,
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
  simulatingSpike: boolean;
  onSimulateSpike: () => Promise<void>;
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
  simulatingSpike,
  onSimulateSpike,
  onRefreshAlerts,
}: AlertsPanelProps) {
  const [cityId, setCityId] = useState(selectedCity.id);
  const [profile, setProfile] = useState<VulnerabilityProfileId>(selectedProfileId);
  const [pm25Threshold, setPm25Threshold] = useState(60);
  const [coldWaveTempC, setColdWaveTempC] = useState(10);
  const [channel, setChannel] = useState<'email' | 'sms'>('email');
  const [target, setTarget] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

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
        text: `Alert rule saved (${res.subscription.subscriptionId}) · ${res.snsRegistration.mode}.`,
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
    <aside className="flex flex-col rounded-lg border border-[#E2E8F0] bg-white">
      {/* Header & Subscription Form */}
      <div className="p-5">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-[#0F4C81]" />
          <h3 className="text-base font-semibold text-[#0F172A]">
            Automated Smog Alerts
          </h3>
        </div>
        <p className="mt-1 text-xs text-[#475569]">
          Receive an email alert when air quality crosses your safe threshold.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">
                City
              </label>
              <select
                value={cityId}
                onChange={(e) => setCityId(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-sm text-[#0F172A] focus:border-[#0F4C81] focus:outline-none"
              >
                {availableCities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.region})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">
                Profile
              </label>
              <select
                value={profile}
                onChange={(e) =>
                  setProfile(e.target.value as VulnerabilityProfileId)
                }
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-sm text-[#0F172A] focus:border-[#0F4C81] focus:outline-none"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">
                PM2.5 Limit (µg/m³)
              </label>
              <input
                type="number"
                min={10}
                max={500}
                value={pm25Threshold}
                onChange={(e) => setPm25Threshold(Number(e.target.value))}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-sm tabular-nums text-[#0F172A] focus:border-[#0F4C81] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">
                Cold Limit (°C)
              </label>
              <input
                type="number"
                min={-15}
                max={30}
                step={0.5}
                value={coldWaveTempC}
                onChange={(e) => setColdWaveTempC(Number(e.target.value))}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-sm tabular-nums text-[#0F172A] focus:border-[#0F4C81] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">
                Channel
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as 'email' | 'sms')}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-sm text-[#0F172A] focus:border-[#0F4C81] focus:outline-none"
              >
                <option value="email">Email</option>
                <option value="sms">SMS</option>
              </select>
            </div>

            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#475569]">
                {channel === 'email' ? 'Email Address' : 'Phone (E.164)'}
              </label>
              <input
                type={channel === 'email' ? 'email' : 'tel'}
                required
                placeholder={
                  channel === 'email' ? 'name@example.com' : '+919876543210'
                }
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#0F4C81] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#0F4C81] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1E293B] disabled:opacity-50"
          >
            {submitting ? 'Saving Alert Rule...' : 'Enable Threshold Alert'}
          </button>

          {feedback && (
            <p
              className={`rounded-lg border px-3 py-2 text-xs ${
                feedback.type === 'success'
                  ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]'
                  : 'border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C]'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </form>
      </div>

      {/* Active Subscriptions */}
      <div className="border-t border-[#E2E8F0] px-5 py-4">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
          Active Subscriptions ({subscriptions.length})
        </h4>
        {subscriptions.length === 0 ? (
          <p className="mt-2 text-xs text-[#64748B]">
            No alert rules configured yet.
          </p>
        ) : (
          <div className="mt-2.5 max-h-40 space-y-2 overflow-y-auto pr-0.5">
            {subscriptions.map((sub) => (
              <div
                key={sub.subscriptionId}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#0F172A]">
                    {sub.channel === 'email' ? (
                      <Mail className="h-3.5 w-3.5 shrink-0 text-[#0F4C81]" />
                    ) : (
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#0F4C81]" />
                    )}
                    <span className="truncate">{sub.target}</span>
                    <span className="shrink-0 rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#475569]">
                      {sub.cityName}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] tabular-nums text-[#64748B]">
                    PM2.5 ≥ {sub.pm25Threshold} µg/m³ · Temp ≤ {sub.coldWaveTempC}°C
                    {Number.isFinite(sub.latitude) && Number.isFinite(sub.longitude)
                      ? ` · (${sub.latitude.toFixed(2)}, ${sub.longitude.toFixed(2)})`
                      : ''}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleDelete(sub.subscriptionId)}
                  aria-label={`Remove subscription ${sub.subscriptionId}`}
                  className="rounded p-1 text-[#64748B] transition hover:bg-white hover:text-[#B91C1C]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Dispatch Log */}
      <div className="border-t border-[#E2E8F0] px-5 py-4">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
          Alert Dispatch Log ({alertLogs.length})
        </h4>
        {alertLogs.length === 0 ? (
          <p className="mt-2 text-xs text-[#64748B]">
            No alerts dispatched yet.
          </p>
        ) : (
          <div className="mt-2.5 max-h-40 space-y-2 overflow-y-auto pr-0.5">
            {alertLogs.map((log) => (
              <div
                key={log.alertId}
                className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-[#0F172A]">{log.cityName}</span>
                    {log.severity === 'SIMULATED_DEMO' && (
                      <span className="rounded border border-[#FECACA] bg-[#FEE2E2] px-1.5 py-0.5 text-[10px] font-semibold text-[#B91C1C]">
                        TEST EVENT · Synthetic Spike
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-[#64748B]">
                    {log.deliveryMode} · {log.snsMessageId}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] tabular-nums text-[#475569]">
                  PM2.5 {log.pm25} µg/m³ · {log.temperatureC}°C ·{' '}
                  {new Date(log.triggeredAtIso).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Subtle Footer Box: System Test / Live Cloud Demo */}
      <div className="mt-auto rounded-b-lg border-t border-[#E2E8F0] bg-[#F8FAFC] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            <FlaskConical className="h-3.5 w-3.5 text-[#475569]" />
            System Test / Live Cloud Demo
          </div>
        </div>
        <p className="mt-1 text-xs text-[#475569]">
          Trigger a test smog spike through API Gateway, Lambda, DynamoDB, and SNS.
        </p>

        <button
          type="button"
          onClick={onSimulateSpike}
          disabled={simulatingSpike}
          className="mt-3 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#1E293B] transition hover:border-[#94A3B8] hover:bg-[#F1F5F9] disabled:opacity-50"
        >
          {simulatingSpike ? 'Running Spike Trace...' : 'Simulate Smog Spike (Demo)'}
        </button>

        {lastSpikeTrace && (
          <div className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center rounded border border-[#FECACA] bg-white px-2 py-0.5 text-[10px] font-bold tracking-wide text-[#B91C1C]">
                TEST EVENT · Synthetic Spike
              </span>
              <span className="font-mono text-[10px] text-[#B91C1C]">
                {lastSpikeTrace.alertLog.snsMessageId}
              </span>
            </div>
            <ul className="mt-2 space-y-1 text-[11px] text-[#0F172A]">
              {lastSpikeTrace.pipelineTrace.map((step) => (
                <li key={step} className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-[#15803D]" />
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </aside>
  );
}
