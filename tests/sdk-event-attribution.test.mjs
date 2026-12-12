import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  SdkEventAttributionError,
  ingestCustomerEvents,
  flushAttributedBatch,
  runSdkAttributionBenchmark,
} = require('../dist/index.js');

const BASE_CONFIG = {
  nowMs: 1_760_000_000_000,
  maxClockSkewMs: 300_000,
  allowedChannels: ['web', 'ios', 'android', 'api'],
};

describe('SDK Event Attribution & Deduplication Gate', () => {
  test('1. Normal case: valid events are attributed cleanly with exact totals and integer cents', async () => {
    const events = [
      { eventId: 'evt-1', eventType: 'signup', anonymousId: 'anon-9', userId: 'usr-1', channel: 'web', timestampMs: BASE_CONFIG.nowMs - 1000, amountCents: 0 },
      { eventId: 'evt-2', eventType: 'purchase', userId: 'usr-1', channel: 'ios', timestampMs: BASE_CONFIG.nowMs, amountCents: 4999 },
    ];
    const report = ingestCustomerEvents(events, BASE_CONFIG);
    assert.equal(report.totalReceived, 2);
    assert.equal(report.accepted.length, 2);
    assert.equal(report.duplicateCount, 0);
    assert.equal(report.rejected.length, 0);
    assert.equal(report.acceptedRevenueCents, 4999);

    let flushed = 0;
    const res = await flushAttributedBatch(events, BASE_CONFIG, async (clean) => {
      flushed = clean.length;
      return { synced: clean.length };
    });
    assert.equal(flushed, 2);
    assert.equal(res.sinkResult.synced, 2);
  });

  test('2. Empty input: empty array or missing config fields throw clear SdkEventAttributionError', () => {
    assert.throws(() => ingestCustomerEvents([], BASE_CONFIG), SdkEventAttributionError);
    assert.throws(() => ingestCustomerEvents(null, BASE_CONFIG), SdkEventAttributionError);
    assert.throws(
      () => ingestCustomerEvents([{ eventId: 'e1', eventType: 'click', userId: 'u1', channel: 'web', timestampMs: BASE_CONFIG.nowMs }], { nowMs: 0 }),
      SdkEventAttributionError,
    );
  });

  test('3. Malformed input: rejects missing identity link, float cents, unknown channel, and duplicates', () => {
    const batch = [
      { eventId: 'e-noid', eventType: 'view', channel: 'web', timestampMs: BASE_CONFIG.nowMs },
      { eventId: 'e-float', eventType: 'purchase', userId: 'u1', channel: 'web', timestampMs: BASE_CONFIG.nowMs, amountCents: 19.99 },
      { eventId: 'e-chan', eventType: 'view', userId: 'u1', channel: 'carrier_pigeon', timestampMs: BASE_CONFIG.nowMs },
      { eventId: 'e-ok', eventType: 'view', anonymousId: 'anon-1', channel: 'web', timestampMs: BASE_CONFIG.nowMs },
      { eventId: 'e-ok', eventType: 'view', anonymousId: 'anon-1', channel: 'web', timestampMs: BASE_CONFIG.nowMs },
    ];
    const report = ingestCustomerEvents(batch, BASE_CONFIG);
    assert.equal(report.accepted.length, 1);
    assert.equal(report.duplicateCount, 1);
    assert.equal(report.rejected.length, 3);
    assert.equal(report.rejected[0].reason, 'missing_identity');
    assert.equal(report.rejected[1].reason, 'invalid_amount_cents');
    assert.equal(report.rejected[2].reason, 'disallowed_channel');
  });

  test('4. Boundary values: exact maxClockSkewMs accepted, +1ms rejected as future timestamp', () => {
    const events = [
      { eventId: 'e-edge-ok', eventType: 'ping', userId: 'u1', channel: 'api', timestampMs: BASE_CONFIG.nowMs + 300_000, amountCents: 0 },
      { eventId: 'e-edge-bad', eventType: 'ping', userId: 'u1', channel: 'api', timestampMs: BASE_CONFIG.nowMs + 300_001, amountCents: 0 },
    ];
    const report = ingestCustomerEvents(events, BASE_CONFIG);
    assert.equal(report.accepted.length, 1);
    assert.equal(report.accepted[0].eventId, 'e-edge-ok');
    assert.equal(report.rejected.length, 1);
    assert.equal(report.rejected[0].reason, 'timestamp_in_future');
  });

  test('5. Dependency failure: downstream sink timeout/rejection wraps into SdkEventAttributionError', async () => {
    const valid = [{ eventId: 'e-sink', eventType: 'view', userId: 'u1', channel: 'web', timestampMs: BASE_CONFIG.nowMs }];
    await assert.rejects(
      () => flushAttributedBatch(valid, BASE_CONFIG, async () => { throw new Error('downstream ETIMEDOUT'); }),
      (err) => err instanceof SdkEventAttributionError && /Telemetry sink delivery failed.*ETIMEDOUT/.test(err.message),
    );
  });

  test('6. Conservation property: totalReceived === accepted + duplicateCount + rejected across mixed batches', () => {
    const seen = new Set(['pre-seen']);
    const mixed = [
      { eventId: 'pre-seen', eventType: 'open', userId: 'u1', channel: 'web', timestampMs: BASE_CONFIG.nowMs },
      { eventId: 'fresh-1', eventType: 'purchase', userId: 'u2', channel: 'android', timestampMs: BASE_CONFIG.nowMs, amountCents: 100 },
      { eventId: 'fresh-1', eventType: 'purchase', userId: 'u2', channel: 'android', timestampMs: BASE_CONFIG.nowMs, amountCents: 100 },
      { eventId: 'bad-neg', eventType: 'purchase', userId: 'u2', channel: 'android', timestampMs: BASE_CONFIG.nowMs, amountCents: -5 },
      { eventId: '', eventType: 'open', userId: 'u3', channel: 'web', timestampMs: BASE_CONFIG.nowMs },
    ];
    const report = ingestCustomerEvents(mixed, { ...BASE_CONFIG, seenEventIds: seen });
    assert.equal(report.totalReceived, report.accepted.length + report.duplicateCount + report.rejected.length);
    assert.equal(report.acceptedRevenueCents, 100);
  });

  test('7. Benchmark comparison: gated ingestion catches all 10/10 attribution cases vs naive baseline', () => {
    const summary = runSdkAttributionBenchmark();
    assert.equal(summary.totalCases, 10);
    assert.ok(summary.baselineMatched < summary.gatedMatched);
    assert.equal(summary.gatedMatched, 10);
  });
});
