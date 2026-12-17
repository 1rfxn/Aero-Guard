import crypto from 'node:crypto';
import {
  PublishCommand,
  SNSClient,
  SubscribeCommand,
} from '@aws-sdk/client-sns';
import { StorageAdapter } from '../storage/storageAdapter.js';
import {
  AlertLogEntry,
  AlertSubscription,
  CityConfig,
  VulnerabilityProfileId,
} from '../types.js';

export interface DispatchAlertInput {
  city: CityConfig;
  profile: VulnerabilityProfileId;
  severity: AlertLogEntry['severity'];
  pm25: number;
  temperatureC: number;
  subject: string;
  message: string;
  recipientCount: number;
}

export class NotificationService {
  private readonly snsClient: SNSClient | null;
  private readonly topicArn: string | undefined;

  constructor() {
    const snsMode = (process.env.SNS_MODE ?? '').toLowerCase();
    this.topicArn = process.env.SNS_TOPIC_ARN;
    if (snsMode !== 'local' && this.topicArn) {
      this.snsClient = new SNSClient({ region: process.env.AWS_REGION });
    } else {
      this.snsClient = null;
    }
  }

  async registerSnsEndpoint(subscription: AlertSubscription): Promise<{
    mode: 'aws-sns' | 'local-mock-sns';
    status: string;
  }> {
    if (!this.snsClient || !this.topicArn) {
      return { mode: 'local-mock-sns', status: 'registered-local' };
    }

    const protocol = subscription.channel === 'sms' ? 'sms' : 'email';
    await this.snsClient.send(
      new SubscribeCommand({
        TopicArn: this.topicArn,
        Protocol: protocol,
        Endpoint: subscription.target,
      })
    );
    return {
      mode: 'aws-sns',
      status:
        protocol === 'email'
          ? 'pending-email-confirmation'
          : 'subscribed-sms',
    };
  }

  async dispatchAlert(
    storage: StorageAdapter,
    input: DispatchAlertInput
  ): Promise<AlertLogEntry> {
    const triggeredAtIso = new Date().toISOString();
    const alertId = crypto.randomUUID().slice(0, 8);
    let snsMessageId = `local-sns-${alertId}`;
    let deliveryMode: AlertLogEntry['deliveryMode'] = 'local-mock-sns';

    if (this.snsClient && this.topicArn) {
      const res = await this.snsClient.send(
        new PublishCommand({
          TopicArn: this.topicArn,
          Subject: input.subject.slice(0, 100),
          Message: input.message,
          MessageAttributes: {
            cityId: { DataType: 'String', StringValue: input.city.id },
            severity: { DataType: 'String', StringValue: input.severity },
            profile: { DataType: 'String', StringValue: input.profile },
          },
        })
      );
      snsMessageId = res.MessageId ?? snsMessageId;
      deliveryMode = 'aws-sns';
    } else {
      console.info('[LOCAL-SNS-DISPATCH]', {
        topicArn: 'arn:aws:sns:local:000000000000:AeroGuardAlertsTopic',
        subject: input.subject,
        city: input.city.name,
        pm25: input.pm25,
        temperatureC: input.temperatureC,
        recipientCount: input.recipientCount,
      });
    }

    const entry: AlertLogEntry = {
      alertId,
      cityId: input.city.id,
      cityName: input.city.name,
      profile: input.profile,
      severity: input.severity,
      pm25: input.pm25,
      temperatureC: input.temperatureC,
      subject: input.subject,
      message: input.message,
      snsMessageId,
      deliveryMode,
      recipientCount: input.recipientCount,
      triggeredAtIso,
    };

    await storage.saveAlertLog(entry);
    return entry;
  }
}
