// Copyright (c) 2024-2026 Soumya Debnath. All Rights Reserved.
// Licensed under the Business Source License 1.1 (BSL 1.1).

export enum PipelineStage {
  RECEIPT = 'RECEIPT',
  PARSING = 'PARSING',
  MATCHING = 'MATCHING',
  LOADING = 'LOADING'
}

export enum TriageSeverity {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW'
}

export interface DataSubmissionBatch {
  batchId: string;
  partnerId: string;
  authToken: string;
  fileName: string;
  format: 'csv' | 'json';
  content: string;
  submittedAt?: number;
}

export interface RecordProcessingTrace {
  recordIndex: number;
  entityKey?: string;
  raw: any;
  parsed?: any;
  matchedEntity?: any;
  status: 'SUCCESS' | 'FAILED';
  failedStage?: PipelineStage;
  failureReason?: string;
}

export interface StageMetrics {
  processed: number;
  errors: number;
}

export interface PipelineTraceReport {
  batchId: string;
  partnerId: string;
  fileName: string;
  totalRecords: number;
  successfulRecords: number;
  failedRecords: number;
  stageBreakdown: Record<PipelineStage, StageMetrics>;
  triageSeverity: TriageSeverity;
  customerExplanation: string;
  traces: RecordProcessingTrace[];
}

export interface PartnerConfig {
  partnerId: string;
  secretToken: string;
  allowedScheduleWindows?: { startHour: number; endHour: number };
}

export class ChannelDataPipelineTraceEngine {
  private partners: Map<string, PartnerConfig> = new Map();
  private catalog: Map<string, Record<string, any>> = new Map();
  private loadedDatabase: Map<string, any[]> = new Map();

  /**
   * Register a partner with authorization credentials and optional submission schedule window.
   */
  registerPartner(
    partnerId: string,
    secretToken: string,
    allowedScheduleWindows?: { startHour: number; endHour: number }
  ): void {
    if (!partnerId || !partnerId.trim()) {
      throw new TypeError('ChannelDataPipelineTraceEngine: partnerId must be a non-empty string');
    }
    if (!secretToken || !secretToken.trim()) {
      throw new TypeError('ChannelDataPipelineTraceEngine: secretToken must be a non-empty string');
    }
    if (allowedScheduleWindows) {
      const { startHour, endHour } = allowedScheduleWindows;
      if (
        typeof startHour !== 'number' ||
        typeof endHour !== 'number' ||
        startHour < 0 ||
        startHour > 24 ||
        endHour < 0 ||
        endHour > 24 ||
        startHour > endHour
      ) {
        throw new RangeError(
          `Invalid schedule window [${startHour}, ${endHour}]: hours must be between 0 and 24 with start <= end`
        );
      }
    }
    this.partners.set(partnerId, { partnerId, secretToken, allowedScheduleWindows });
  }

  /**
   * Register reference catalog entity for master data matching (e.g., account ID, product SKU, partner code).
   */
  registerCatalogEntity(entityKey: string, metadata: Record<string, any>): void {
    if (!entityKey || !entityKey.trim()) {
      throw new TypeError('ChannelDataPipelineTraceEngine: entityKey must be a non-empty string');
    }
    this.catalog.set(entityKey, metadata || {});
  }

  /**
   * Trace an incoming data submission across receipt, parsing, matching, and database loading.
   */
  async processBatch(submission: DataSubmissionBatch): Promise<PipelineTraceReport> {
    if (!submission || typeof submission !== 'object') {
      throw new TypeError('ChannelDataPipelineTraceEngine: submission must be an object');
    }
    if (!submission.batchId || !submission.batchId.trim()) {
      throw new TypeError('ChannelDataPipelineTraceEngine: batchId must be a non-empty string');
    }
    if (!submission.partnerId || !submission.partnerId.trim()) {
      throw new TypeError('ChannelDataPipelineTraceEngine: partnerId must be a non-empty string');
    }
    if (!submission.fileName || !submission.fileName.trim()) {
      throw new TypeError('ChannelDataPipelineTraceEngine: fileName must be a non-empty string');
    }
    if (!['csv', 'json'].includes(submission.format)) {
      throw new TypeError(`ChannelDataPipelineTraceEngine: Unsupported format '${submission.format}', must be 'csv' or 'json'`);
    }

    const stageBreakdown: Record<PipelineStage, StageMetrics> = {
      [PipelineStage.RECEIPT]: { processed: 0, errors: 0 },
      [PipelineStage.PARSING]: { processed: 0, errors: 0 },
      [PipelineStage.MATCHING]: { processed: 0, errors: 0 },
      [PipelineStage.LOADING]: { processed: 0, errors: 0 }
    };

    const traces: RecordProcessingTrace[] = [];

    // STAGE 1: RECEIPT (Auth verification, file presence, schedule window)
    stageBreakdown[PipelineStage.RECEIPT].processed = 1;
    const partner = this.partners.get(submission.partnerId);

    if (!partner || partner.secretToken !== submission.authToken) {
      stageBreakdown[PipelineStage.RECEIPT].errors = 1;
      return {
        batchId: submission.batchId,
        partnerId: submission.partnerId,
        fileName: submission.fileName,
        totalRecords: 0,
        successfulRecords: 0,
        failedRecords: 0,
        stageBreakdown,
        triageSeverity: TriageSeverity.CRITICAL,
        customerExplanation: `Receipt failed: Authentication token invalid or unrecognized partner ID '${submission.partnerId}'. Please verify API credentials.`,
        traces
      };
    }

    if (partner.allowedScheduleWindows) {
      const submissionTime = new Date(submission.submittedAt || Date.now());
      const currentHour = submissionTime.getUTCHours();
      const { startHour, endHour } = partner.allowedScheduleWindows;
      if (currentHour < startHour || currentHour > endHour) {
        stageBreakdown[PipelineStage.RECEIPT].errors = 1;
        return {
          batchId: submission.batchId,
          partnerId: submission.partnerId,
          fileName: submission.fileName,
          totalRecords: 0,
          successfulRecords: 0,
          failedRecords: 0,
          stageBreakdown,
          triageSeverity: TriageSeverity.HIGH,
          customerExplanation: `Receipt failed: Submission received at ${currentHour}:00 UTC, which is outside the agreed delivery window (${startHour}:00 - ${endHour}:00 UTC).`,
          traces
        };
      }
    }

    if (submission.content === undefined || submission.content === null || !submission.content.trim()) {
      stageBreakdown[PipelineStage.RECEIPT].errors = 1;
      return {
        batchId: submission.batchId,
        partnerId: submission.partnerId,
        fileName: submission.fileName,
        totalRecords: 0,
        successfulRecords: 0,
        failedRecords: 0,
        stageBreakdown,
        triageSeverity: TriageSeverity.HIGH,
        customerExplanation: `Receipt failed: Submitted file '${submission.fileName}' is empty or contains only whitespace.`,
        traces
      };
    }

    // STAGE 2: PARSING
    let rawItems: any[] = [];
    try {
      if (submission.format === 'json') {
        const parsedJson = JSON.parse(submission.content);
        rawItems = Array.isArray(parsedJson) ? parsedJson : [parsedJson];
      } else {
        // CSV parsing: first row header, remaining rows data
        const lines = submission.content
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0);

        if (lines.length <= 1) {
          rawItems = [];
        } else {
          const headers = lines[0].split(',').map((h) => h.trim());
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map((c) => c.trim());
            if (cols.length !== headers.length) {
              traces.push({
                recordIndex: i - 1,
                raw: lines[i],
                status: 'FAILED',
                failedStage: PipelineStage.PARSING,
                failureReason: `Malformed CSV row: Expected ${headers.length} columns, found ${cols.length}`
              });
              stageBreakdown[PipelineStage.PARSING].errors++;
              continue;
            }
            const item: Record<string, any> = {};
            headers.forEach((h, idx) => {
              item[h] = cols[idx];
            });
            rawItems.push(item);
          }
        }
      }
    } catch (parseErr: any) {
      stageBreakdown[PipelineStage.PARSING].errors = 1;
      return {
        batchId: submission.batchId,
        partnerId: submission.partnerId,
        fileName: submission.fileName,
        totalRecords: 0,
        successfulRecords: 0,
        failedRecords: 0,
        stageBreakdown,
        triageSeverity: TriageSeverity.CRITICAL,
        customerExplanation: `Parsing failed: Unable to parse file '${submission.fileName}' as ${submission.format.toUpperCase()} (${parseErr?.message || String(parseErr)}). Please review file formatting.`,
        traces
      };
    }

    const totalRecords = rawItems.length + traces.length;
    stageBreakdown[PipelineStage.PARSING].processed += totalRecords;

    // STAGE 3 & 4: MATCHING and LOADING
    const successfullyLoaded: any[] = [];

    for (let idx = 0; idx < rawItems.length; idx++) {
      const item = rawItems[idx];
      const recordIdx = idx + traces.filter((t) => t.failedStage === PipelineStage.PARSING).length;

      // Extract entity key (e.g., id, entityId, sku, partnerCode)
      const entityKey = item.entityId || item.id || item.sku || item.partnerCode || item.key;
      stageBreakdown[PipelineStage.MATCHING].processed++;

      if (!entityKey) {
        stageBreakdown[PipelineStage.MATCHING].errors++;
        traces.push({
          recordIndex: recordIdx,
          raw: item,
          parsed: item,
          status: 'FAILED',
          failedStage: PipelineStage.MATCHING,
          failureReason: "Missing identifier attribute ('entityId', 'id', 'sku', or 'partnerCode') for catalog matching"
        });
        continue;
      }

      const matchedMetadata = this.catalog.get(entityKey);
      if (!matchedMetadata) {
        stageBreakdown[PipelineStage.MATCHING].errors++;
        traces.push({
          recordIndex: recordIdx,
          entityKey,
          raw: item,
          parsed: item,
          status: 'FAILED',
          failedStage: PipelineStage.MATCHING,
          failureReason: `Unmatched entity: Identifier '${entityKey}' does not exist in master catalog reference`
        });
        continue;
      }

      // STAGE 4: LOADING
      stageBreakdown[PipelineStage.LOADING].processed++;
      const loadedRecord = {
        ...item,
        _matched: matchedMetadata,
        _loadedAt: Date.now(),
        _batchId: submission.batchId
      };
      successfullyLoaded.push(loadedRecord);

      traces.push({
        recordIndex: recordIdx,
        entityKey,
        raw: item,
        parsed: item,
        matchedEntity: matchedMetadata,
        status: 'SUCCESS'
      });
    }

    if (successfullyLoaded.length > 0) {
      const currentList = this.loadedDatabase.get(submission.partnerId) || [];
      this.loadedDatabase.set(submission.partnerId, currentList.concat(successfullyLoaded));
    }

    const successfulRecords = successfullyLoaded.length;
    const failedRecords = traces.filter((t) => t.status === 'FAILED').length;

    // Determine triage severity and generate customer explanation
    let triageSeverity = TriageSeverity.LOW;
    let customerExplanation = `Batch '${submission.batchId}' processed successfully: ${successfulRecords} of ${totalRecords} records loaded into database.`;

    if (failedRecords > 0) {
      if (successfulRecords === 0 && totalRecords > 0) {
        triageSeverity = TriageSeverity.CRITICAL;
        const topReason = traces.find((t) => t.status === 'FAILED')?.failureReason;
        customerExplanation = `Complete batch failure on '${submission.fileName}': 0 of ${totalRecords} records loaded. Root cause: ${topReason}.`;
      } else {
        const failRate = failedRecords / totalRecords;
        triageSeverity = failRate > 0.3 ? TriageSeverity.HIGH : TriageSeverity.MEDIUM;
        const parsingErrors = stageBreakdown[PipelineStage.PARSING].errors;
        const matchingErrors = stageBreakdown[PipelineStage.MATCHING].errors;
        customerExplanation = `Partial ingestion on '${submission.fileName}': ${successfulRecords} records loaded, ${failedRecords} records quarantined (${parsingErrors} parsing format issues, ${matchingErrors} unmatched catalog references).`;
      }
    }

    return {
      batchId: submission.batchId,
      partnerId: submission.partnerId,
      fileName: submission.fileName,
      totalRecords,
      successfulRecords,
      failedRecords,
      stageBreakdown,
      triageSeverity,
      customerExplanation,
      traces
    };
  }

  /**
   * Triage an ingestion report into structured support ticket classifications and partner responses.
   */
  triageIssue(report: PipelineTraceReport): { action: string; priority: string; customerNotice: string } {
    if (!report || typeof report !== 'object') {
      throw new TypeError('ChannelDataPipelineTraceEngine: report must be an object');
    }

    if (report.failedRecords === 0) {
      return {
        action: 'CLOSE_TICKET_AUTO',
        priority: 'P4',
        customerNotice: `File '${report.fileName}' was loaded without errors (${report.successfulRecords} records processed).`
      };
    }

    if (report.stageBreakdown[PipelineStage.RECEIPT].errors > 0) {
      return {
        action: 'REQUEST_CREDENTIAL_VERIFICATION',
        priority: 'P1',
        customerNotice: report.customerExplanation
      };
    }

    if (report.stageBreakdown[PipelineStage.PARSING].errors > 0) {
      return {
        action: 'REQUEST_SCHEMA_CORRECTION',
        priority: 'P2',
        customerNotice: `File structure issue in '${report.fileName}': Several rows deviate from expected column formats. Please export using comma delimiter with matching column headers.`
      };
    }

    return {
      action: 'INITIATE_CATALOG_SYNC',
      priority: report.triageSeverity === TriageSeverity.CRITICAL ? 'P1' : 'P3',
      customerNotice: report.customerExplanation
    };
  }
}
