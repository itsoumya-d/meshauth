import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  DEFAULT_RUBRIC,
  EventEmitter,
  MeshAuth,
  evaluateBatchQuality,
  verifyAndRepairAuthLoop,
  verifyAuthArtifact,
} from '../dist/index.mjs';

const VALID_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJlMTIzNA';

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.max(0, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

function fmt(n, digits = 3) {
  return n.toFixed(digits);
}

function makeBatch(size) {
  const base = Date.parse('2026-12-01T12:00:00.000Z');
  const out = [];
  for (let i = 0; i < size; i++) {
    out.push({
      eventId: `evt-${i}`,
      deviceId: `dev-${i % 10}`,
      metric: (i * 7) % 101,
      status: i % 5 === 0 ? 'warn' : 'ok',
      recordedAt: new Date(base - (i % 30) * 1000).toISOString(),
    });
  }
  return out;
}

export async function runBenchmarks() {
  const results = [];

  // 1. EventEmitter + MeshAuth construction/emit latency
  const emitter = new EventEmitter();
  let seen = 0;
  emitter.on('auth', () => {
    seen += 1;
  });
  const emitterSamples = [];
  const tEmitStart = performance.now();
  for (let i = 0; i < 5000; i++) {
    const t0 = performance.now();
    MeshAuth.isSupported();
    emitter.emit('auth', i);
    emitterSamples.push(performance.now() - t0);
  }
  const emitTotalMs = performance.now() - tEmitStart;
  results.push({
    name: 'MeshAuth.isSupported + EventEmitter.emit',
    units: '5,000 calls',
    p50Ms: percentile(emitterSamples, 50),
    p95Ms: percentile(emitterSamples, 95),
    throughput: (5000 / emitTotalMs) * 1000,
    outcome: `${seen}/5000 delivered`,
  });

  // 2. verifyAuthArtifact scoring
  const validArtifact = {
    success: true,
    credentialId: 'cred-100',
    username: 'alice@example.com',
    rpId: 'auth.example.com',
    origin: 'https://auth.example.com',
    createdAt: 1_760_000_000_000,
    expiresAt: 1_760_003_600_000,
    token: VALID_TOKEN,
  };
  const verifySamples = [];
  let verifyPass = 0;
  const tVerStart = performance.now();
  for (let i = 0; i < 1000; i++) {
    const t0 = performance.now();
    const res = verifyAuthArtifact(validArtifact, DEFAULT_RUBRIC);
    verifySamples.push(performance.now() - t0);
    if (res.passed) verifyPass += 1;
  }
  const verTotalMs = performance.now() - tVerStart;
  results.push({
    name: 'verifyAuthArtifact (DEFAULT_RUBRIC)',
    units: '1,000 artifacts',
    p50Ms: percentile(verifySamples, 50),
    p95Ms: percentile(verifySamples, 95),
    throughput: (1000 / verTotalMs) * 1000,
    outcome: `${verifyPass}/1000 passed (score 100)`,
  });

  // 3. verifyAndRepairAuthLoop on broken fixture
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meshauth-bench-'));
  const ledgerPath = path.join(tmpDir, 'repair.jsonl');
  const rubricPath = path.resolve('rubric.json');
  const repairSamples = [];
  let repaired = 0;
  let initialSum = 0;
  let finalSum = 0;
  const tRepStart = performance.now();
  for (let i = 0; i < 200; i++) {
    const broken = {
      success: true,
      credentialId: `cred-${i}`,
      username: '  alice@example.com  ',
      rpId: '  AUTH.EXAMPLE.COM  ',
      origin: '  HTTPS://AUTH.EXAMPLE.COM/  ',
      createdAt: 1_760_000_000_000,
      expiresAt: 1_750_000_000_000,
      token: VALID_TOKEN,
    };
    const t0 = performance.now();
    const res = await verifyAndRepairAuthLoop(broken, { ledgerPath, rubricPath });
    repairSamples.push(performance.now() - t0);
    initialSum += res.initialScore;
    finalSum += res.finalScore;
    if (res.passed) repaired += 1;
  }
  const repTotalMs = performance.now() - tRepStart;
  fs.rmSync(tmpDir, { recursive: true, force: true });
  results.push({
    name: 'verifyAndRepairAuthLoop (broken fixture)',
    units: '200 loops',
    p50Ms: percentile(repairSamples, 50),
    p95Ms: percentile(repairSamples, 95),
    throughput: (200 / repTotalMs) * 1000,
    outcome: `${repaired}/200 repaired (${initialSum / 200} -> ${finalSum / 200})`,
  });

  // 4. evaluateBatchQuality on fixed telemetry batch
  const records = makeBatch(100);
  const contract = {
    contractId: 'bench-telemetry-v1',
    requiredColumns: ['eventId', 'deviceId', 'metric', 'recordedAt'],
    numericBounds: { metric: { min: 0, max: 100 } },
    allowedValues: { status: ['ok', 'warn'] },
    uniqueKey: 'eventId',
    maxErrorRate: 0.0,
    freshnessField: 'recordedAt',
    maxSkewMs: 60_000,
    referenceTimeMs: Date.parse('2026-12-01T12:00:00.000Z'),
  };
  const gateSamples = [];
  let gatePass = 0;
  const tGateStart = performance.now();
  for (let i = 0; i < 100; i++) {
    const t0 = performance.now();
    const report = evaluateBatchQuality(records, contract);
    gateSamples.push(performance.now() - t0);
    if (report.passed && report.validRecords.length === 100) gatePass += 1;
  }
  const gateTotalMs = performance.now() - tGateStart;
  results.push({
    name: 'evaluateBatchQuality (100 records/batch)',
    units: '100 batches',
    p50Ms: percentile(gateSamples, 50),
    p95Ms: percentile(gateSamples, 95),
    throughput: (10000 / gateTotalMs) * 1000,
    outcome: `${gatePass}/100 batches passed (records/s)`,
  });

  return results;
}

function toMarkdown(results) {
  const lines = [
    '# MeshAuth Benchmark Results (2026-12-21)',
    '',
    `Measured on Node ${process.version} (${process.platform} ${process.arch}) via \`node bench/run.mjs\`.`,
    '',
    '| Benchmark | Workload | p50 (ms) | p95 (ms) | Throughput (ops/s) | Outcome |',
    '| --- | --- | ---: | ---: | ---: | --- |',
  ];
  for (const r of results) {
    lines.push(
      `| ${r.name} | ${r.units} | ${fmt(r.p50Ms)} | ${fmt(r.p95Ms)} | ${Math.round(r.throughput).toLocaleString('en-US')} | ${r.outcome} |`,
    );
  }
  lines.push('');
  lines.push('All runs execute offline against `./dist/index.mjs` on fixed deterministic fixtures.');
  return lines.join('\n') + '\n';
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const results = await runBenchmarks();
  const md = toMarkdown(results);
  const writeIdx = process.argv.indexOf('--write');
  if (writeIdx !== -1 && process.argv[writeIdx + 1]) {
    const outPath = path.resolve(process.argv[writeIdx + 1]);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, md, 'utf-8');
  }
  process.stdout.write(md);
}
