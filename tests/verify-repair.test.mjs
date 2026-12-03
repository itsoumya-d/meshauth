import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_RUBRIC,
  VerifyRepairError,
  loadRubric,
  verifyAuthArtifact,
  verifyAndRepairAuthLoop,
} from '../dist/index.mjs';

const VALID_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJlMTIzNA';

test('test_load_rubric_valid_and_malformed: loads rubric.json weights summing to 100 and rejects bad rubrics', async () => {
  const cfg = await loadRubric(path.resolve('rubric.json'));
  assert.equal(cfg.passThreshold, 80);
  const weightSum = cfg.checks.reduce((s, c) => s + c.weight, 0);
  assert.equal(weightSum, 100);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'meshauth-rubric-'));
  const badPath = path.join(tmp, 'bad.json');
  fs.writeFileSync(badPath, JSON.stringify({ version: '1.0', passThreshold: 80, checks: [{ id: 'a', weight: 10 }] }));
  await assert.rejects(() => loadRubric(badPath), (e) => e instanceof VerifyRepairError && e.code === 'INVALID_RUBRIC');
});

test('test_broken_mechanical_fixture_passes_after_repair: repairs formatting/bounds under threshold and writes JSONL ledger', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'meshauth-ledger-'));
  const ledgerPath = path.join(tmp, 'repair.jsonl');
  const broken = {
    success: true,
    credentialId: 'cred-9001',
    username: '  alice@example.com  ',
    rpId: '  AUTH.EXAMPLE.COM  ',
    origin: '  HTTPS://AUTH.EXAMPLE.COM/  ',
    createdAt: 1_760_000_000_000,
    expiresAt: 1_750_000_000_000, // inverted!
    token: VALID_TOKEN,
  };

  const pre = verifyAuthArtifact(broken, DEFAULT_RUBRIC);
  assert.equal(pre.score, 25);
  assert.equal(pre.passed, false);

  const res = await verifyAndRepairAuthLoop(broken, { ledgerPath, rubricPath: path.resolve('rubric.json') });
  assert.equal(res.initialScore, 25);
  assert.equal(res.finalScore, 100);
  assert.equal(res.passed, true);
  assert.equal(res.roundsExecuted, 1);
  assert.equal(res.artifact.rpId, 'auth.example.com');
  assert.equal(res.artifact.origin, 'https://auth.example.com');
  assert.ok(res.artifact.expiresAt >= res.artifact.createdAt);

  const lines = fs.readFileSync(ledgerPath, 'utf-8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 1);
  assert.equal(lines[0].score, 100);
  assert.equal(lines[0].passed, true);
});

test('test_non_mechanical_fault_reported_and_left_untouched: leaves missing credentialId and broken JWT untouched', async () => {
  const flawed = {
    success: true,
    credentialId: '',
    username: 'bob',
    rpId: 'EXAMPLE.COM',
    origin: 'https://example.com/',
    createdAt: 1_760_000_000_000,
    expiresAt: 1_760_003_600_000,
    token: 'broken.token', // only 2 segments!
    scopes: [],
    metadata: {},
  };

  const res = await verifyAndRepairAuthLoop(flawed);
  assert.equal(res.passed, false);
  assert.equal(res.artifact.credentialId, '');
  assert.equal(res.artifact.token, 'broken.token');
  assert.equal(res.artifact.rpId, 'example.com'); // mechanical repaired
  assert.ok(res.finalVerification.humanReport.some((msg) => msg.includes('credentialId')));
  assert.ok(res.finalVerification.humanReport.some((msg) => msg.includes('token')));
});

test('test_boundary_max_rounds_cap_and_clean_short_circuit: short-circuits clean artifact and caps rounds at 3', async () => {
  const clean = {
    success: true,
    credentialId: 'cred-1',
    username: 'carol',
    rpId: 'auth.example.com',
    origin: 'https://auth.example.com',
    createdAt: 1_760_000_000_000,
    expiresAt: 1_760_003_600_000,
    token: VALID_TOKEN,
    scopes: ['openid'],
    metadata: { device: 'platform' },
  };
  const cleanRes = await verifyAndRepairAuthLoop(clean, { maxRounds: 10 });
  assert.equal(cleanRes.initialScore, 100);
  assert.equal(cleanRes.finalScore, 100);
  assert.equal(cleanRes.roundsExecuted, 0);

  const nonMech = { ...clean, credentialId: '' };
  const capRes = await verifyAndRepairAuthLoop(nonMech, { maxRounds: 99 });
  assert.ok(capRes.roundsExecuted <= 3);
  assert.equal(capRes.passed, false);
});

test('test_empty_and_non_object_input_errors: throws on null/array and surfaces missing fields on empty object', async () => {
  assert.throws(() => verifyAuthArtifact(null), (e) => e instanceof VerifyRepairError && e.code === 'INVALID_ARTIFACT');
  await assert.rejects(() => verifyAndRepairAuthLoop([]), (e) => e instanceof VerifyRepairError && e.code === 'INVALID_ARTIFACT');

  const emptyRes = await verifyAndRepairAuthLoop({});
  assert.equal(emptyRes.passed, false);
  assert.ok(emptyRes.finalVerification.nonMechanicalFaults.length >= 2);
});

test('test_rubric_missing_file_dependency_error: raises clear RUBRIC_LOAD_ERROR when rubricPath is missing', async () => {
  await assert.rejects(
    () => loadRubric('/nonexistent/dir/missing-rubric.json'),
    (e) => e instanceof VerifyRepairError && e.code === 'RUBRIC_LOAD_ERROR',
  );
});
