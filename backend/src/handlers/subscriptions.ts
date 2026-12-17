import crypto from 'node:crypto';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { getProfileById, resolveCity } from '../config/cities.js';
import { NotificationService } from '../services/notificationService.js';
import { getStorageAdapter } from '../storage/storageAdapter.js';
import { AlertSubscription } from '../types.js';
import { jsonResponse, parseJsonBody } from './httpUtils.js';

interface SubscribePayload {
  cityId?: string;
  cityName?: string;
  region?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
  profile?: string;
  pm25Threshold?: number;
  coldWaveTempC?: number;
  channel?: 'email' | 'sms';
  target?: string;
}

export async function handler(
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext?.http?.method ?? 'GET';
  if (method === 'OPTIONS') {
    return jsonResponse(204, {});
  }

  const storage = getStorageAdapter();
  const path = event.rawPath ?? '';

  try {
    if (method === 'GET' && path.includes('/alerts/history')) {
      const logs = await storage.listAlertLogs(25);
      return jsonResponse(200, { logs });
    }

    if (method === 'GET') {
      const cityId = event.queryStringParameters?.city;
      const subscriptions = await storage.listSubscriptions(cityId);
      const logs = await storage.listAlertLogs(15);
      return jsonResponse(200, { subscriptions, logs });
    }

    if (method === 'POST') {
      const body = parseJsonBody<SubscribePayload>(event);
      const city = resolveCity({
        cityId: body.cityId,
        cityName: body.cityName,
        region: body.region,
        latitude: body.latitude,
        longitude: body.longitude,
        timezone: body.timezone,
      });
      const profile = getProfileById(body.profile);
      const channel = body.channel === 'sms' ? 'sms' : 'email';
      const target = (body.target ?? '').trim();

      if (!target) {
        return jsonResponse(400, {
          error:
            channel === 'email'
              ? 'Please provide a valid email address for alerts.'
              : 'Please provide a valid phone number in E.164 format (e.g. +919876543210).',
        });
      }

      if (channel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
        return jsonResponse(400, { error: 'Invalid email address format.' });
      }

      if (channel === 'sms' && !/^\+[1-9]\d{7,14}$/.test(target)) {
        return jsonResponse(400, {
          error: 'Phone number must be in E.164 format (e.g. +919876543210).',
        });
      }

      const pm25Threshold = Number(body.pm25Threshold ?? profile.pm25CautionMax);
      const coldWaveTempC = Number(body.coldWaveTempC ?? profile.coldWaveTempC);

      if (Number.isNaN(pm25Threshold) || pm25Threshold < 10 || pm25Threshold > 500) {
        return jsonResponse(400, {
          error: 'PM2.5 threshold must be between 10 and 500 µg/m³.',
        });
      }

      if (Number.isNaN(coldWaveTempC) || coldWaveTempC < -15 || coldWaveTempC > 30) {
        return jsonResponse(400, {
          error: 'Cold-wave temperature threshold must be between -15°C and 30°C.',
        });
      }

      const subscription: AlertSubscription = {
        subscriptionId: crypto.randomUUID().slice(0, 8),
        cityId: city.id,
        cityName: city.name,
        region: city.region,
        latitude: city.latitude,
        longitude: city.longitude,
        timezone: city.timezone,
        profile: profile.id,
        pm25Threshold: Math.round(pm25Threshold),
        coldWaveTempC: Number(coldWaveTempC.toFixed(1)),
        channel,
        target,
        enabled: true,
        createdAtIso: new Date().toISOString(),
      };

      await storage.saveSubscription(subscription);
      const notifier = new NotificationService();
      const snsRegistration = await notifier.registerSnsEndpoint(subscription);

      return jsonResponse(201, {
        subscription,
        snsRegistration,
      });
    }

    if (method === 'DELETE') {
      const id =
        event.pathParameters?.id ?? path.split('/').filter(Boolean).pop() ?? '';
      if (!id) {
        return jsonResponse(400, { error: 'Subscription ID is required.' });
      }
      const deleted = await storage.deleteSubscription(id);
      if (!deleted) {
        return jsonResponse(404, { error: 'Subscription not found.' });
      }
      return jsonResponse(200, { deleted: true, subscriptionId: id });
    }

    return jsonResponse(405, { error: `Unsupported method ${method}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Subscription error';
    return jsonResponse(400, { error: message });
  }
}
