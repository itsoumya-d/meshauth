export class SdkEventAttributionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SdkEventAttributionError';
  }
}

export interface TelemetryEventInput {
  eventId: string;
  eventType: string;
  anonymousId?: string;
  userId?: string;
  channel: string;
  timestampMs: number;
  amountCents?: number;
  properties?: Record<string, unknown>;
}

export interface AttributionConfig {
  nowMs: number;
  maxClockSkewMs?: number;
  allowedChannels?: readonly string[];
  seenEventIds?: Set<string>;
}

export interface AttributedEventRecord {
  eventId: string;
  eventType: string;
  identityKey: string;
  anonymousId?: string;
  userId?: string;
  channel: string;
  timestampMs: number;
  amountCents: number;
}

export interface RejectedEventRecord {
  index: number;
  eventId: string;
  reason: string;
}

export interface IngestionReport {
  totalReceived: number;
  accepted: AttributedEventRecord[];
  duplicateCount: number;
  rejected: RejectedEventRecord[];
  acceptedRevenueCents: number;
}

export interface AttributionBenchmarkResult {
  totalCases: number;
  baselineMatched: number;
  gatedMatched: number;
  baselineAccuracy: number;
  gatedAccuracy: number;
}

const DEFAULT_CHANNELS = ['web', 'ios', 'android', 'api'] as const;

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

export function ingestCustomerEvents(
  events: readonly TelemetryEventInput[],
  config: AttributionConfig,
): IngestionReport {
  if (!Array.isArray(events) || events.length === 0) {
    throw new SdkEventAttributionError('events must be a non-empty array');
  }
  if (!config || typeof config.nowMs !== 'number' || !Number.isFinite(config.nowMs) || config.nowMs <= 0) {
    throw new SdkEventAttributionError('config.nowMs must be a positive epoch millisecond timestamp');
  }
  const maxSkewMs = config.maxClockSkewMs ?? 300_000;
  if (typeof maxSkewMs !== 'number' || !Number.isFinite(maxSkewMs) || maxSkewMs < 0) {
    throw new SdkEventAttributionError('config.maxClockSkewMs must be a non-negative number');
  }

  const allowed = new Set(config.allowedChannels ?? DEFAULT_CHANNELS);
  const seen = new Set(config.seenEventIds ?? []);
  const accepted: AttributedEventRecord[] = [];
  const rejected: RejectedEventRecord[] = [];
  let duplicateCount = 0;
  let acceptedRevenueCents = 0;

  events.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') {
      rejected.push({ index, eventId: '', reason: 'invalid_event_object' });
      return;
    }
    const eventId = nonEmptyString(raw.eventId);
    if (!eventId) {
      rejected.push({ index, eventId: '', reason: 'missing_event_id' });
      return;
    }
    if (seen.has(eventId)) {
      duplicateCount += 1;
      return;
    }
    const eventType = nonEmptyString(raw.eventType);
    if (!eventType) {
      rejected.push({ index, eventId, reason: 'missing_event_type' });
      return;
    }
    const userId = nonEmptyString(raw.userId) ?? undefined;
    const anonymousId = nonEmptyString(raw.anonymousId) ?? undefined;
    const identityKey = userId ?? anonymousId;
    if (!identityKey) {
      rejected.push({ index, eventId, reason: 'missing_identity' });
      return;
    }
    const channel = nonEmptyString(raw.channel);
    if (!channel || !allowed.has(channel)) {
      rejected.push({ index, eventId, reason: 'disallowed_channel' });
      return;
    }
    if (typeof raw.timestampMs !== 'number' || !Number.isFinite(raw.timestampMs) || raw.timestampMs <= 0) {
      rejected.push({ index, eventId, reason: 'invalid_timestamp' });
      return;
    }
    if (raw.timestampMs > config.nowMs + maxSkewMs) {
      rejected.push({ index, eventId, reason: 'timestamp_in_future' });
      return;
    }
    const cents = raw.amountCents ?? 0;
    if (typeof cents !== 'number' || !Number.isInteger(cents) || cents < 0) {
      rejected.push({ index, eventId, reason: 'invalid_amount_cents' });
      return;
    }

    seen.add(eventId);
    acceptedRevenueCents += cents;
    accepted.push({ eventId, eventType, identityKey, anonymousId, userId, channel, timestampMs: raw.timestampMs, amountCents: cents });
  });

  if (config.seenEventIds) {
    for (const id of seen) config.seenEventIds.add(id);
  }
  return { totalReceived: events.length, accepted, duplicateCount, rejected, acceptedRevenueCents };
}

export async function flushAttributedBatch<T>(
  events: readonly TelemetryEventInput[],
  config: AttributionConfig,
  sinkFn: (accepted: AttributedEventRecord[]) => Promise<T>,
): Promise<{ report: IngestionReport; sinkResult: T | null }> {
  if (typeof sinkFn !== 'function') {
    throw new SdkEventAttributionError('sinkFn must be a callable function');
  }
  const report = ingestCustomerEvents(events, config);
  if (report.accepted.length === 0) {
    return { report, sinkResult: null };
  }
  try {
    const sinkResult = await sinkFn(report.accepted);
    return { report, sinkResult };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new SdkEventAttributionError(`Telemetry sink delivery failed: ${detail}`);
  }
}

export function runSdkAttributionBenchmark(): AttributionBenchmarkResult {
  const nowMs = 1_760_000_000_000;
  const cfg: AttributionConfig = { nowMs, maxClockSkewMs: 300_000 };
  const cases: Array<{ batch: TelemetryEventInput[]; expectedAccept: number }> = [
    { batch: [{ eventId: 'b1', eventType: 'signup', userId: 'u1', channel: 'web', timestampMs: nowMs, amountCents: 0 }], expectedAccept: 1 },
    { batch: [{ eventId: 'b2', eventType: 'purchase', anonymousId: 'a2', channel: 'ios', timestampMs: nowMs - 1000, amountCents: 2500 }], expectedAccept: 1 },
    { batch: [{ eventId: 'b3', eventType: 'open', userId: 'u3', channel: 'android', timestampMs: nowMs + 300_000 }], expectedAccept: 1 },
    { batch: [{ eventId: '', eventType: 'click', userId: 'u4', channel: 'web', timestampMs: nowMs }], expectedAccept: 0 },
    { batch: [{ eventId: 'b5', eventType: 'click', channel: 'web', timestampMs: nowMs }], expectedAccept: 0 },
    { batch: [{ eventId: 'b6', eventType: 'purchase', userId: 'u6', channel: 'web', timestampMs: nowMs, amountCents: 12.5 }], expectedAccept: 0 },
    { batch: [{ eventId: 'b7', eventType: 'purchase', userId: 'u7', channel: 'web', timestampMs: nowMs, amountCents: -100 }], expectedAccept: 0 },
    { batch: [{ eventId: 'b8', eventType: 'view', userId: 'u8', channel: 'unknown', timestampMs: nowMs }], expectedAccept: 0 },
    { batch: [{ eventId: 'b9', eventType: 'ping', userId: 'u9', channel: 'api', timestampMs: nowMs + 300_001 }], expectedAccept: 0 },
    {
      batch: [
        { eventId: 'b10', eventType: 'purchase', userId: 'u10', channel: 'web', timestampMs: nowMs, amountCents: 500 },
        { eventId: 'b10', eventType: 'purchase', userId: 'u10', channel: 'web', timestampMs: nowMs, amountCents: 500 },
      ],
      expectedAccept: 1,
    },
  ];

  const baselineMatched = cases.filter((c) => c.batch.length === c.expectedAccept).length;
  const gatedMatched = cases.filter((c) => ingestCustomerEvents(c.batch, cfg).accepted.length === c.expectedAccept).length;
  const totalCases = cases.length;
  return {
    totalCases,
    baselineMatched,
    gatedMatched,
    baselineAccuracy: Number((baselineMatched / totalCases).toFixed(4)),
    gatedAccuracy: Number((gatedMatched / totalCases).toFixed(4)),
  };
}
