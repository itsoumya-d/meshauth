// Copyright (c) 2024-2026 Soumya Debnath. All Rights Reserved.
// Licensed under the Business Source License 1.1 (BSL 1.1).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const dist = require('../dist/index.js');

const {
  ChannelDataPipelineTraceEngine,
  PipelineStage,
  TriageSeverity
} = dist;

describe('ChannelDataPipelineTraceEngine', () => {
  test('1. Normal case: valid data submission passes receipt, parsing, matching, and loading', async () => {
    const engine = new ChannelDataPipelineTraceEngine();
    engine.registerPartner('partner-us-east', 'sec-tok-99');
    engine.registerCatalogEntity('SKU-1001', { name: 'Industrial Valve A', unitPrice: 120.0 });
    engine.registerCatalogEntity('SKU-1002', { name: 'Industrial Valve B', unitPrice: 240.0 });

    const csvContent = 'sku,quantity,reportedPrice\nSKU-1001,10,120.0\nSKU-1002,5,240.0';
    const report = await engine.processBatch({
      batchId: 'batch-normal-1',
      partnerId: 'partner-us-east',
      authToken: 'sec-tok-99',
      fileName: 'pos_sales_20261128.csv',
      format: 'csv',
      content: csvContent
    });

    assert.equal(report.batchId, 'batch-normal-1');
    assert.equal(report.totalRecords, 2);
    assert.equal(report.successfulRecords, 2);
    assert.equal(report.failedRecords, 0);
    assert.equal(report.triageSeverity, TriageSeverity.LOW);
    assert.ok(report.customerExplanation.includes('2 of 2 records loaded into database'));

    const triage = engine.triageIssue(report);
    assert.equal(triage.action, 'CLOSE_TICKET_AUTO');
    assert.equal(triage.priority, 'P4');
  });

  test('2. Empty input validation: rejects empty IDs, missing partner, or invalid format', async () => {
    const engine = new ChannelDataPipelineTraceEngine();

    assert.throws(
      () => engine.registerPartner('', 'token'),
      /partnerId must be a non-empty string/
    );

    assert.throws(
      () => engine.registerPartner('p1', '   '),
      /secretToken must be a non-empty string/
    );

    assert.throws(
      () => engine.registerCatalogEntity('', { name: 'X' }),
      /entityKey must be a non-empty string/
    );

    await assert.rejects(
      async () => engine.processBatch(null),
      /submission must be an object/
    );

    await assert.rejects(
      async () => engine.processBatch({
        batchId: '',
        partnerId: 'p1',
        authToken: 't',
        fileName: 'f.csv',
        format: 'csv',
        content: 'data'
      }),
      /batchId must be a non-empty string/
    );

    await assert.rejects(
      async () => engine.processBatch({
        batchId: 'b1',
        partnerId: 'p1',
        authToken: 't',
        fileName: 'f.csv',
        format: 'xml', // unsupported
        content: 'data'
      }),
      /Unsupported format 'xml'/
    );
  });

  test('3. Malformed input: catches CSV parsing row deviations and invalid schedule windows', async () => {
    const engine = new ChannelDataPipelineTraceEngine();

    // Invalid schedule window bounds
    assert.throws(
      () => engine.registerPartner('p1', 'token', { startHour: 18, endHour: 6 }), // start > end
      /Invalid schedule window/
    );

    assert.throws(
      () => engine.registerPartner('p2', 'token', { startHour: -1, endHour: 12 }),
      /Invalid schedule window/
    );

    engine.registerPartner('partner-malformed', 'token-123');
    engine.registerCatalogEntity('SKU-1', { name: 'Valid' });

    // CSV with inconsistent columns
    const malformedCsv = 'sku,qty,price\nSKU-1,10,50\nSKU-INVALID-ROW-ONLY-ONE-COL\nSKU-1,20,100';
    const report = await engine.processBatch({
      batchId: 'batch-malformed-1',
      partnerId: 'partner-malformed',
      authToken: 'token-123',
      fileName: 'sales_bad.csv',
      format: 'csv',
      content: malformedCsv
    });

    assert.equal(report.totalRecords, 3);
    assert.equal(report.successfulRecords, 2);
    assert.equal(report.failedRecords, 1);
    assert.equal(report.stageBreakdown[PipelineStage.PARSING].errors, 1);

    const triage = engine.triageIssue(report);
    assert.equal(triage.action, 'REQUEST_SCHEMA_CORRECTION');
    assert.equal(triage.priority, 'P2');
  });

  test('4. Boundary values: 0-record files, single-record JSON, and boundary schedule window', async () => {
    const engine = new ChannelDataPipelineTraceEngine();
    engine.registerPartner('partner-bounds', 'token-bounds', { startHour: 0, endHour: 24 });
    engine.registerCatalogEntity('SINGLE-1', { desc: 'Solo' });

    // Single-record JSON
    const report = await engine.processBatch({
      batchId: 'batch-single',
      partnerId: 'partner-bounds',
      authToken: 'token-bounds',
      fileName: 'single.json',
      format: 'json',
      content: JSON.stringify({ entityId: 'SINGLE-1', amount: 500 })
    });
    assert.equal(report.totalRecords, 1);
    assert.equal(report.successfulRecords, 1);
    assert.equal(report.failedRecords, 0);

    // Empty content boundary
    const emptyReport = await engine.processBatch({
      batchId: 'batch-empty',
      partnerId: 'partner-bounds',
      authToken: 'token-bounds',
      fileName: 'empty.csv',
      format: 'csv',
      content: '   \n  '
    });
    assert.equal(emptyReport.stageBreakdown[PipelineStage.RECEIPT].errors, 1);
    assert.equal(emptyReport.triageSeverity, TriageSeverity.HIGH);
    assert.ok(emptyReport.customerExplanation.includes('empty or contains only whitespace'));
  });

  test('5. Dependency failure / unmatched entity: produces plain customer explanation and ticket triage', async () => {
    const engine = new ChannelDataPipelineTraceEngine();
    engine.registerPartner('partner-unmatched', 'token-unmatched');
    // Deliberately no entities in catalog

    const report = await engine.processBatch({
      batchId: 'batch-unmatched-1',
      partnerId: 'partner-unmatched',
      authToken: 'token-unmatched',
      fileName: 'orders.json',
      format: 'json',
      content: JSON.stringify([
        { id: 'UNKNOWN-SKU-999', qty: 10 }
      ])
    });

    assert.equal(report.totalRecords, 1);
    assert.equal(report.successfulRecords, 0);
    assert.equal(report.failedRecords, 1);
    assert.equal(report.stageBreakdown[PipelineStage.MATCHING].errors, 1);
    assert.equal(report.triageSeverity, TriageSeverity.CRITICAL);
    assert.ok(report.customerExplanation.includes("Identifier 'UNKNOWN-SKU-999' does not exist"));

    const triage = engine.triageIssue(report);
    assert.equal(triage.action, 'INITIATE_CATALOG_SYNC');
    assert.equal(triage.priority, 'P1');
  });

  test('6. Invariance property: totalRecords === successfulRecords + failedRecords and stage metrics consistency', async () => {
    const engine = new ChannelDataPipelineTraceEngine();
    engine.registerPartner('partner-inv', 'token-inv');

    // Register 5 matching entities
    for (let i = 0; i < 5; i++) {
      engine.registerCatalogEntity(`ITEM-${i}`, { title: `Item ${i}` });
    }

    // Submit batch with 10 records: 5 match, 5 unknown
    const items = [];
    for (let i = 0; i < 10; i++) {
      items.push({ entityId: `ITEM-${i}`, value: i * 10 });
    }

    const report = await engine.processBatch({
      batchId: 'batch-invariance-check',
      partnerId: 'partner-inv',
      authToken: 'token-inv',
      fileName: 'invariance_items.json',
      format: 'json',
      content: JSON.stringify(items)
    });

    assert.equal(report.totalRecords, 10);
    assert.equal(report.successfulRecords, 5);
    assert.equal(report.failedRecords, 5);
    assert.equal(report.totalRecords, report.successfulRecords + report.failedRecords);
    assert.equal(report.stageBreakdown[PipelineStage.MATCHING].processed, 10);
    assert.equal(report.stageBreakdown[PipelineStage.MATCHING].errors, 5);
    assert.equal(report.stageBreakdown[PipelineStage.LOADING].processed, 5);
  });
});
