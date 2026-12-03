// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const RUBRIC_PATH = path.join(REPO_ROOT, 'rubric-pipeline.json');

describe('MeshAuth PipelineTraceReport verify-and-repair loop', () => {
  test('pipeline_verify_repair_fixes_mechanical_and_logs_jsonl', async () => {
    const { verifyAndRepairPipelineLoop } = await import(path.join(REPO_ROOT, 'dist', 'index.mjs'));
    const broken = {
      batchId: ' batch-01 ',
      partnerId: ' partner-nz ',
      fileName: ' orders.csv ',
      totalRecords: -1,
      successfulRecords: 1,
      failedRecords: 0,
      triageSeverity: ' low ',
      customerExplanation: 'Processed 1 valid record cleanly.',
      traces: [{ recordIndex: 0, raw: {}, status: 'SUCCESS' }],
    };
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ma-pipe-'));
    const ledgerPath = path.join(tmpDir, 'pipeline-repair.jsonl');
    try {
      const res = await verifyAndRepairPipelineLoop(broken, { rubricPath: RUBRIC_PATH, ledgerPath });
      assert.equal(res.initialScore, 25);
      assert.equal(res.finalScore, 100);
      assert.equal(res.passed, true);
      assert.equal(res.roundsExecuted, 1);
      assert.deepEqual(res.nonMechanicalFaults, []);

      const lines = (await fs.readFile(ledgerPath, 'utf-8')).trim().split('\n');
      assert.equal(lines.length, 1);
      const entry = JSON.parse(lines[0]);
      assert.equal(entry.round, 1);
      assert.equal(entry.score, 100);
      assert.equal(entry.passed, true);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  test('pipeline_verify_repair_preserves_non_mechanical_faults', async () => {
    const { verifyAndRepairPipelineLoop } = await import(path.join(REPO_ROOT, 'dist', 'index.mjs'));
    const humanFault = {
      batchId: '',
      partnerId: 'partner-nz',
      fileName: 'orders.csv',
      totalRecords: 0,
      successfulRecords: 0,
      failedRecords: 0,
      stageBreakdown: {
        RECEIPT: { processed: 0, errors: 0 },
        PARSING: { processed: 0, errors: 0 },
        MATCHING: { processed: 0, errors: 0 },
        LOADING: { processed: 0, errors: 0 },
      },
      triageSeverity: 'LOW',
      customerExplanation: '',
      traces: [],
    };
    const res = await verifyAndRepairPipelineLoop(humanFault, { rubricPath: RUBRIC_PATH });
    assert.equal(res.passed, false);
    assert.equal(res.finalScore, 75);
    assert.equal(res.finalArtifact.batchId, '');
    assert.equal(res.finalArtifact.customerExplanation, '');
    assert.ok(res.nonMechanicalFaults.includes('identity_and_explanation_present'));
    assert.ok(res.humanReport.length > 0);
  });

  test('pipeline_verify_repair_passing_report_takes_zero_rounds', async () => {
    const { verifyAndRepairPipelineLoop } = await import(path.join(REPO_ROOT, 'dist', 'index.mjs'));
    const valid = {
      batchId: 'batch-10',
      partnerId: 'partner-10',
      fileName: 'sync.json',
      totalRecords: 1,
      successfulRecords: 1,
      failedRecords: 0,
      stageBreakdown: {
        RECEIPT: { processed: 1, errors: 0 },
        PARSING: { processed: 1, errors: 0 },
        MATCHING: { processed: 1, errors: 0 },
        LOADING: { processed: 1, errors: 0 },
      },
      triageSeverity: 'LOW',
      customerExplanation: 'All records loaded successfully.',
      traces: [{ recordIndex: 0, raw: {}, status: 'SUCCESS' }],
    };
    const res = await verifyAndRepairPipelineLoop(valid, { rubricPath: RUBRIC_PATH });
    assert.equal(res.initialScore, 100);
    assert.equal(res.finalScore, 100);
    assert.equal(res.passed, true);
    assert.equal(res.roundsExecuted, 0);
  });

  test('pipeline_verify_repair_rejects_bad_rubric_weights', async () => {
    const { verifyAndRepairPipelineLoop } = await import(path.join(REPO_ROOT, 'dist', 'index.mjs'));
    const valid = { batchId: 'b1', partnerId: 'p1', fileName: 'f.json' };
    await assert.rejects(
      () =>
        verifyAndRepairPipelineLoop(valid, {
          rubric: { version: '1', passThreshold: 80, maxRounds: 3, checks: [{ id: 'batch_ids_trimmed', weight: 50, threshold: 1, kind: 'mechanical', description: 'x' }] },
        }),
      /sum to 100/
    );
  });

  test('pipeline_verify_repair_rejects_non_object_input', async () => {
    const { verifyPipelineTraceReport } = await import(path.join(REPO_ROOT, 'dist', 'index.mjs'));
    assert.throws(() => verifyPipelineTraceReport(null), /must be a JSON object/);
  });
});
