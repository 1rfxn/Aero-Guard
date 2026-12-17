import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';
import {
  ActionVerdict,
  BestOutdoorWindow,
  CityConfig,
  CurrentConditions,
  ProfileThresholds,
} from '../types.js';

export async function generateHealthNote(
  city: CityConfig,
  profile: ProfileThresholds,
  conditions: CurrentConditions,
  verdict: ActionVerdict,
  bestWindow: BestOutdoorWindow
): Promise<{ note: string; source: 'deterministic' | 'amazon-bedrock' }> {
  const deterministic = buildDeterministicNote(
    city,
    profile,
    conditions,
    verdict,
    bestWindow
  );

  if (process.env.ENABLE_BEDROCK !== 'true') {
    return { note: deterministic, source: 'deterministic' };
  }

  const modelId =
    process.env.BEDROCK_MODEL_ID ?? 'anthropic.claude-3-haiku-20240307-v1:0';

  try {
    const client = new BedrockRuntimeClient({
      region: process.env.AWS_REGION ?? 'ap-south-1',
    });

    const prompt = [
      `You are AeroGuard Winter, a concise winter air-quality and cold-weather health advisor.`,
      `City: ${city.name}. Vulnerability profile: ${profile.label}.`,
      `Current: PM2.5=${conditions.pm25} µg/m³, PM10=${conditions.pm10} µg/m³, US AQI=${conditions.usAqi}, Temp=${conditions.temperatureC}°C, Humidity=${conditions.humidityPct}%, Visibility=${conditions.visibilityM}m (${conditions.fogLabel}).`,
      `Verdict: ${verdict}. Best 2h window: ${bestWindow.startLocalLabel}-${bestWindow.endLocalLabel} (avg PM2.5 ${bestWindow.avgPm25} µg/m³).`,
      `Write 2 short, practical sentences of actionable health guidance with no medical diagnosis claims.`,
    ].join('\n');

    const body = JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 140,
      temperature: 0.2,
      messages: [{ role: 'user', content: prompt }],
    });

    const response = await client.send(
      new InvokeModelCommand({
        modelId,
        contentType: 'application/json',
        accept: 'application/json',
        body: new TextEncoder().encode(body),
      }),
      { abortSignal: AbortSignal.timeout(4500) }
    );

    const decoded = JSON.parse(new TextDecoder().decode(response.body)) as {
      content?: Array<{ text?: string }>;
    };
    const text = decoded.content?.[0]?.text?.trim();
    if (text) {
      return { note: text, source: 'amazon-bedrock' };
    }
  } catch (err) {
    console.warn('Bedrock fallback triggered:', err);
  }

  return { note: deterministic, source: 'deterministic' };
}

function buildDeterministicNote(
  city: CityConfig,
  profile: ProfileThresholds,
  conditions: CurrentConditions,
  verdict: ActionVerdict,
  bestWindow: BestOutdoorWindow
): string {
  const maskAdvice =
    conditions.pm25 > profile.pm25SafeMax
      ? 'Wear a well-fitted N95/FFP2 mask if stepping outside'
      : 'No heavy mask needed for brief errands';

  const coldAdvice =
    conditions.temperatureC <= profile.coldWaveTempC
      ? 'and cover your nose/mouth with a warm scarf to prevent cold-air airway irritation.'
      : 'and stay hydrated in dry winter air.';

  if (verdict === 'AVOID_OUTDOORS') {
    return `In ${city.name}, winter particulate load (${conditions.pm25} µg/m³) poses high risk for ${profile.label} users. ${maskAdvice} ${coldAdvice} Prefer indoor light stretching until ${bestWindow.startLocalLabel}.`;
  }

  if (verdict === 'CAUTION') {
    return `Conditions in ${city.name} require pacing for ${profile.label} users (${conditions.pm25} µg/m³ PM2.5, ${conditions.temperatureC}°C). ${maskAdvice} ${coldAdvice}`;
  }

  return `Air and temperature in ${city.name} are favorable for ${profile.label} activity right now. Best clear-air window continues through ${bestWindow.endLocalLabel}.`;
}
