import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBenchmarks } from '../bench/run.mjs';

test('runBenchmarks returns finite, positive measurements and exact outcomes', async () => {
  const results = await runBenchmarks();
  assert.equal(results.length, 4);
  for (const r of results) {
    assert.ok(r.name.length > 0);
    assert.ok(Number.isFinite(r.p50Ms) && r.p50Ms >= 0);
    assert.ok(Number.isFinite(r.p95Ms) && r.p95Ms >= r.p50Ms);
    assert.ok(Number.isFinite(r.throughput) && r.throughput > 0);
  }
  assert.equal(results[0].outcome, '5000/5000 delivered');
  assert.equal(results[1].outcome, '1000/1000 passed (score 100)');
  assert.equal(results[2].outcome, '200/200 repaired (25 -> 100)');
  assert.equal(results[3].outcome, '100/100 batches passed (records/s)');
});
