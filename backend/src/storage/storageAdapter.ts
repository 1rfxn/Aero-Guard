import fs from 'node:fs/promises';
import path from 'node:path';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  AlertLogEntry,
  AlertSubscription,
  StoredSnapshot,
} from '../types.js';

function mapSubscriptionItem(item: Record<string, unknown>): AlertSubscription {
  return {
    subscriptionId: item.subscriptionId as string,
    cityId: item.cityId as string,
    cityName: item.cityName as string,
    region: item.region as string | undefined,
    latitude: Number(item.latitude ?? 0),
    longitude: Number(item.longitude ?? 0),
    timezone: item.timezone as string | undefined,
    profile: item.profile as AlertSubscription['profile'],
    pm25Threshold: item.pm25Threshold as number,
    coldWaveTempC: item.coldWaveTempC as number,
    channel: item.channel as AlertSubscription['channel'],
    target: item.target as string,
    enabled: item.enabled as boolean,
    createdAtIso: item.createdAtIso as string,
    lastAlertAtIso: item.lastAlertAtIso as string | undefined,
  };
}

export interface StorageAdapter {
  saveSnapshot(snapshot: StoredSnapshot): Promise<void>;
  getLatestSnapshot(cityId: string): Promise<StoredSnapshot | null>;
  saveSubscription(subscription: AlertSubscription): Promise<void>;
  listSubscriptions(cityId?: string): Promise<AlertSubscription[]>;
  deleteSubscription(subscriptionId: string): Promise<boolean>;
  markSubscriptionAlerted(subscriptionId: string, alertedAtIso: string): Promise<void>;
  saveAlertLog(entry: AlertLogEntry): Promise<void>;
  listAlertLogs(limit?: number): Promise<AlertLogEntry[]>;
}

interface LocalStoreSchema {
  items: Record<string, Record<string, unknown>>;
}

export class LocalFileStorage implements StorageAdapter {
  private readonly filePath: string;

  constructor(filePath?: string) {
    this.filePath =
      filePath ??
      path.resolve(process.cwd(), '.local-data', 'aeroguard-store.json');
  }

  private async readStore(): Promise<LocalStoreSchema> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      return JSON.parse(raw) as LocalStoreSchema;
    } catch {
      return { items: {} };
    }
  }

  private async writeStore(data: LocalStoreSchema): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify(data, null, 2), 'utf8');
  }

  private key(pk: string, sk: string): string {
    return `${pk}||${sk}`;
  }

  async saveSnapshot(snapshot: StoredSnapshot): Promise<void> {
    const store = await this.readStore();
    const pk = `LOCATION#${snapshot.cityId}`;

    store.items[this.key(pk, 'LATEST')] = {
      PK: pk,
      SK: 'LATEST',
      entityType: 'SNAPSHOT_LATEST',
      ...snapshot,
    };

    store.items[this.key(pk, `SNAPSHOT#${snapshot.savedAtIso}`)] = {
      PK: pk,
      SK: `SNAPSHOT#${snapshot.savedAtIso}`,
      entityType: 'SNAPSHOT_HISTORY',
      ...snapshot,
    };

    await this.writeStore(store);
  }

  async getLatestSnapshot(cityId: string): Promise<StoredSnapshot | null> {
    const store = await this.readStore();
    const item = store.items[this.key(`LOCATION#${cityId}`, 'LATEST')];
    if (!item) return null;
    return {
      cityId: item.cityId as string,
      conditions: item.conditions as StoredSnapshot['conditions'],
      hourly: item.hourly as StoredSnapshot['hourly'],
      savedAtIso: item.savedAtIso as string,
      source: item.source as StoredSnapshot['source'],
    };
  }

  async saveSubscription(subscription: AlertSubscription): Promise<void> {
    const store = await this.readStore();
    const pk = `SUB#${subscription.subscriptionId}`;
    store.items[this.key(pk, 'META')] = {
      PK: pk,
      SK: 'META',
      GSI1PK: 'SUBSCRIPTIONS',
      GSI1SK: `CITY#${subscription.cityId}#${subscription.subscriptionId}`,
      entityType: 'SUBSCRIPTION',
      ...subscription,
    };
    await this.writeStore(store);
  }

  async listSubscriptions(cityId?: string): Promise<AlertSubscription[]> {
    const store = await this.readStore();
    const prefix = cityId ? `CITY#${cityId}#` : 'CITY#';
    const results: AlertSubscription[] = [];

    for (const item of Object.values(store.items)) {
      if (
        item.GSI1PK === 'SUBSCRIPTIONS' &&
        typeof item.GSI1SK === 'string' &&
        item.GSI1SK.startsWith(prefix)
      ) {
        results.push(mapSubscriptionItem(item));
      }
    }

    return results.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  }

  async deleteSubscription(subscriptionId: string): Promise<boolean> {
    const store = await this.readStore();
    const compositeKey = this.key(`SUB#${subscriptionId}`, 'META');
    if (!store.items[compositeKey]) return false;
    delete store.items[compositeKey];
    await this.writeStore(store);
    return true;
  }

  async markSubscriptionAlerted(subscriptionId: string, alertedAtIso: string): Promise<void> {
    const store = await this.readStore();
    const compositeKey = this.key(`SUB#${subscriptionId}`, 'META');
    const existing = store.items[compositeKey];
    if (existing) {
      existing.lastAlertAtIso = alertedAtIso;
      await this.writeStore(store);
    }
  }

  async saveAlertLog(entry: AlertLogEntry): Promise<void> {
    const store = await this.readStore();
    const pk = 'ALERTLOG';
    const sk = `${entry.triggeredAtIso}#${entry.alertId}`;
    store.items[this.key(pk, sk)] = {
      PK: pk,
      SK: sk,
      entityType: 'ALERT_LOG',
      ...entry,
    };
    await this.writeStore(store);
  }

  async listAlertLogs(limit = 20): Promise<AlertLogEntry[]> {
    const store = await this.readStore();
    const logs = Object.values(store.items)
      .filter((item) => item.PK === 'ALERTLOG')
      .map((item) => ({
        alertId: item.alertId as string,
        cityId: item.cityId as string,
        cityName: item.cityName as string,
        profile: item.profile as AlertLogEntry['profile'],
        severity: item.severity as AlertLogEntry['severity'],
        pm25: item.pm25 as number,
        temperatureC: item.temperatureC as number,
        subject: item.subject as string,
        message: item.message as string,
        snsMessageId: item.snsMessageId as string,
        deliveryMode: item.deliveryMode as AlertLogEntry['deliveryMode'],
        recipientCount: item.recipientCount as number,
        triggeredAtIso: item.triggeredAtIso as string,
      }))
      .sort((a, b) => b.triggeredAtIso.localeCompare(a.triggeredAtIso));

    return logs.slice(0, limit);
  }
}

export class DynamoDbStorage implements StorageAdapter {
  private readonly docClient: DynamoDBDocumentClient;
  private readonly tableName: string;

  constructor(tableName: string, region?: string) {
    const client = new DynamoDBClient({ region: region ?? process.env.AWS_REGION });
    this.docClient = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
    this.tableName = tableName;
  }

  async saveSnapshot(snapshot: StoredSnapshot): Promise<void> {
    const pk = `LOCATION#${snapshot.cityId}`;
    const ttlSeconds = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;

    await Promise.all([
      this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            PK: pk,
            SK: 'LATEST',
            entityType: 'SNAPSHOT_LATEST',
            ...snapshot,
          },
        })
      ),
      this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            PK: pk,
            SK: `SNAPSHOT#${snapshot.savedAtIso}`,
            entityType: 'SNAPSHOT_HISTORY',
            expiresAt: ttlSeconds,
            ...snapshot,
          },
        })
      ),
    ]);
  }

  async getLatestSnapshot(cityId: string): Promise<StoredSnapshot | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: `LOCATION#${cityId}`,
          SK: 'LATEST',
        },
      })
    );
    if (!res.Item) return null;
    return {
      cityId: res.Item.cityId as string,
      conditions: res.Item.conditions as StoredSnapshot['conditions'],
      hourly: res.Item.hourly as StoredSnapshot['hourly'],
      savedAtIso: res.Item.savedAtIso as string,
      source: res.Item.source as StoredSnapshot['source'],
    };
  }

  async saveSubscription(subscription: AlertSubscription): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `SUB#${subscription.subscriptionId}`,
          SK: 'META',
          GSI1PK: 'SUBSCRIPTIONS',
          GSI1SK: `CITY#${subscription.cityId}#${subscription.subscriptionId}`,
          entityType: 'SUBSCRIPTION',
          ...subscription,
        },
      })
    );
  }

  async listSubscriptions(cityId?: string): Promise<AlertSubscription[]> {
    const prefix = cityId ? `CITY#${cityId}#` : 'CITY#';
    const res = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'GSI1',
        KeyConditionExpression: 'GSI1PK = :pk AND begins_with(GSI1SK, :prefix)',
        ExpressionAttributeValues: {
          ':pk': 'SUBSCRIPTIONS',
          ':prefix': prefix,
        },
      })
    );

    return (res.Items ?? [])
      .map((item) => mapSubscriptionItem(item))
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  }

  async deleteSubscription(subscriptionId: string): Promise<boolean> {
    const res = await this.docClient.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: {
          PK: `SUB#${subscriptionId}`,
          SK: 'META',
        },
        ReturnValues: 'ALL_OLD',
      })
    );
    return Boolean(res.Attributes);
  }

  async markSubscriptionAlerted(subscriptionId: string, alertedAtIso: string): Promise<void> {
    await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: {
          PK: `SUB#${subscriptionId}`,
          SK: 'META',
        },
        UpdateExpression: 'SET lastAlertAtIso = :ts',
        ExpressionAttributeValues: {
          ':ts': alertedAtIso,
        },
      })
    );
  }

  async saveAlertLog(entry: AlertLogEntry): Promise<void> {
    const ttlSeconds = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: 'ALERTLOG',
          SK: `${entry.triggeredAtIso}#${entry.alertId}`,
          entityType: 'ALERT_LOG',
          expiresAt: ttlSeconds,
          ...entry,
        },
      })
    );
  }

  async listAlertLogs(limit = 20): Promise<AlertLogEntry[]> {
    const res = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk',
        ExpressionAttributeValues: {
          ':pk': 'ALERTLOG',
        },
        ScanIndexForward: false,
        Limit: limit,
      })
    );

    return (res.Items ?? []).map((item) => ({
      alertId: item.alertId as string,
      cityId: item.cityId as string,
      cityName: item.cityName as string,
      profile: item.profile as AlertLogEntry['profile'],
      severity: item.severity as AlertLogEntry['severity'],
      pm25: item.pm25 as number,
      temperatureC: item.temperatureC as number,
      subject: item.subject as string,
      message: item.message as string,
      snsMessageId: item.snsMessageId as string,
      deliveryMode: item.deliveryMode as AlertLogEntry['deliveryMode'],
      recipientCount: item.recipientCount as number,
      triggeredAtIso: item.triggeredAtIso as string,
    }));
  }
}

let cachedStorage: StorageAdapter | null = null;

export function getStorageAdapter(): StorageAdapter {
  if (cachedStorage) return cachedStorage;

  const mode = (process.env.STORAGE_MODE ?? '').toLowerCase();
  const tableName = process.env.DYNAMODB_TABLE;

  if (mode !== 'local' && tableName && process.env.AWS_LAMBDA_FUNCTION_NAME) {
    cachedStorage = new DynamoDbStorage(tableName);
  } else if (mode === 'aws' && tableName) {
    cachedStorage = new DynamoDbStorage(tableName);
  } else {
    cachedStorage = new LocalFileStorage();
  }

  return cachedStorage;
}
