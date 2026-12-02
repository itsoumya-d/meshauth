// Copyright (c) 2024-2026 Soumya Debnath. All Rights Reserved.
// Licensed under the Business Source License 1.1 (BSL 1.1).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  evaluateBatchQuality,
  publishIfHealthy,
  DataQualityGateError,
} = require('../dist/index.js');

const baseContract = {
  contractId: 'telemetry-events-v1',
  requiredColumns: ['eventId', 'deviceId', 'metric', 'recordedAt'],
  numericBounds: { metric: { min: 0, max: 100 } },
  allowedValues: { status: ['ok', 'warn'] },
  uniqueKey: 'eventId',
  maxErrorRate: 0.25,
  freshnessField: 'recordedAt',
  maxSkewMs: 60_000,
  referenceTimeMs: Date.parse('2026-12-01T12:00:00.000Z'),
};

describe('Downstream Data Quality & Contract Gate', () => {
  test('1. Normal case: valid records pass contract and publish to downstream sink', async () => {
    const records = [
      { eventId: 'e1', deviceId: 'd1', metric: 42, status: 'ok', recordedAt: '2026-12-01T11:59:30.000Z' },
      { eventId: 'e2', deviceId: 'd2', metric: 78, status: 'warn', recordedAt: '2026-12-01T12:00:10.000Z' },
    ];
    let delivered = [];
    const { report, sinkResult } = await publishIfHealthy(records, baseContract, async (clean) => {
      delivered = clean;
      return { loaded: clean.length };
    });
    assert.equal(report.passed, true);
    assert.equal(report.errorRate, 0);
    assert.equal(report.validRecords.length, 2);
    assert.equal(delivered.length, 2);
    assert.deepEqual(sinkResult, { loaded: 2 });
  });

  test('2. Empty input: rejects empty records array, empty contractId, and empty requiredColumns', async () => {
    assert.throws(() => evaluateBatchQuality([], baseContract), /records must be a non-empty array/);
    assert.throws(
      () => evaluateBatchQuality([{ eventId: 'e1' }], { ...baseContract, contractId: '  ' }),
      /contractId must be a non-empty string/,
    );
    assert.throws(
      () => evaluateBatchQuality([{ eventId: 'e1' }], { ...baseContract, requiredColumns: [] }),
      /requiredColumns must be a non-empty array/,
    );
    await assert.rejects(
      () => publishIfHealthy([], baseContract, async () => true),
      /records must be a non-empty array/,
    );
  });

  test('3. Malformed input: quarantines missing columns, bad numbers, invalid enums, duplicate keys, and stale rows', () => {
    const records = [
      null,
      { eventId: 'e1', deviceId: 'd1', metric: 10, status: 'ok', recordedAt: '2026-12-01T12:00:00.000Z' },
      { eventId: 'e1', deviceId: '', metric: Number.NaN, status: 'bad', recordedAt: '2026-12-01T10:00:00.000Z' },
    ];
    const report = evaluateBatchQuality(records, { ...baseContract, maxErrorRate: 0.25 });
    assert.equal(report.passed, false);
    assert.equal(report.validRecords.length, 1);
    assert.equal(report.quarantinedRecords.length, 2);
    const codes = new Set(report.violations.map((v) => v.code));
    assert.ok(codes.has('INVALID_RECORD'));
    assert.ok(codes.has('DUPLICATE_KEY'));
    assert.ok(codes.has('MISSING_COLUMN'));
    assert.ok(codes.has('INVALID_NUMBER'));
    assert.ok(codes.has('ENUM_VIOLATION'));
    assert.ok(codes.has('STALE_TIMESTAMP'));
  });

  test('4. Boundary values: accepts inclusive min/max and exact maxErrorRate, fails one step beyond', async () => {
    const exactBoundary = [
      { eventId: 'b1', deviceId: 'd1', metric: 0, status: 'ok', recordedAt: '2026-12-01T12:00:00.000Z' },
      { eventId: 'b2', deviceId: 'd2', metric: 100, status: 'ok', recordedAt: '2026-12-01T12:01:00.000Z' },
      { eventId: 'b3', deviceId: 'd3', metric: 50, status: 'ok', recordedAt: '2026-12-01T12:00:00.000Z' },
      { eventId: 'b4', deviceId: 'd4', metric: 101, status: 'ok', recordedAt: '2026-12-01T12:00:00.000Z' },
    ];
    // 1 of 4 quarantined = 0.25 == maxErrorRate -> must pass
    const passReport = evaluateBatchQuality(exactBoundary, baseContract);
    assert.equal(passReport.errorRate, 0.25);
    assert.equal(passReport.passed, true);

    // Tightening maxErrorRate to 0.24 fails cleanly and blocks downstream sink
    let called = 0;
    await assert.rejects(
      () => publishIfHealthy(exactBoundary, { ...baseContract, maxErrorRate: 0.24 }, async () => {
        called += 1;
      }),
      (err) => err instanceof DataQualityGateError && err.report.passed === false,
    );
    assert.equal(called, 0);
  });

  test('5. Dependency failure: wraps missing or failing downstream sink with clear error without losing diagnostics', async () => {
    const good = [{ eventId: 's1', deviceId: 'd1', metric: 55, status: 'ok', recordedAt: '2026-12-01T12:00:00.000Z' }];
    await assert.rejects(
      () => publishIfHealthy(good, baseContract, null),
      /downstreamSink must be a function/,
    );
    await assert.rejects(
      () => publishIfHealthy(good, baseContract, async () => {
        throw new Error('upstream warehouse timeout after 5000ms');
      }),
      /Downstream sink failed for 'telemetry-events-v1': upstream warehouse timeout after 5000ms/,
    );
  });

  test('6. Property invariant: valid + quarantined == total, errorRate in [0,1], quarantined indices strictly sorted', () => {
    const mixed = [
      { eventId: 'p1', deviceId: 'd1', metric: 10, status: 'ok', recordedAt: '2026-12-01T12:00:00.000Z' },
      { eventId: 'p2', deviceId: '', metric: 20, status: 'ok', recordedAt: '2026-12-01T12:00:00.000Z' },
      { eventId: 'p3', deviceId: 'd3', metric: 30, status: 'ok', recordedAt: '2026-12-01T12:00:00.000Z' },
      { eventId: 'p3', deviceId: 'd4', metric: 40, status: 'ok', recordedAt: '2026-12-01T12:00:00.000Z' },
    ];
    const report = evaluateBatchQuality(mixed, baseContract);
    assert.equal(report.validRecords.length + report.quarantinedRecords.length, report.totalRecords);
    assert.ok(report.errorRate >= 0 && report.errorRate <= 1);
    for (let i = 1; i < report.quarantinedRecords.length; i += 1) {
      assert.ok(report.quarantinedRecords[i].index > report.quarantinedRecords[i - 1].index);
    }
  });
});
