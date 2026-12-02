// Copyright (c) 2024-2026 Soumya Debnath. All Rights Reserved.
// Licensed under the Business Source License 1.1 (BSL 1.1).

export type QualityViolationCode =
  | 'INVALID_RECORD'
  | 'MISSING_COLUMN'
  | 'INVALID_NUMBER'
  | 'RANGE_VIOLATION'
  | 'ENUM_VIOLATION'
  | 'DUPLICATE_KEY'
  | 'STALE_TIMESTAMP';

export interface NumericBound {
  min?: number;
  max?: number;
  integerOnly?: boolean;
}

export interface DataQualityContract {
  contractId: string;
  requiredColumns: string[];
  numericBounds?: Record<string, NumericBound>;
  allowedValues?: Record<string, string[]>;
  uniqueKey?: string;
  maxErrorRate?: number;
  freshnessField?: string;
  maxSkewMs?: number;
  referenceTimeMs?: number;
}

export interface QualityViolation {
  index: number;
  field: string;
  code: QualityViolationCode;
  message: string;
}

export interface QuarantinedRecord<T = unknown> {
  index: number;
  record: T;
  reasons: string[];
}

export interface DataQualityReport<T = Record<string, unknown>> {
  contractId: string;
  passed: boolean;
  totalRecords: number;
  validRecords: T[];
  quarantinedRecords: QuarantinedRecord[];
  errorRate: number;
  violations: QualityViolation[];
}

export class DataQualityGateError extends Error {
  public readonly report: DataQualityReport<any>;

  constructor(message: string, report: DataQualityReport<any>) {
    super(message);
    this.name = 'DataQualityGateError';
    this.report = report;
  }
}

function assertValidContract(contract: DataQualityContract): void {
  if (!contract || typeof contract !== 'object' || Array.isArray(contract)) {
    throw new TypeError('DataQualityGate: contract must be an object');
  }
  if (typeof contract.contractId !== 'string' || !contract.contractId.trim()) {
    throw new TypeError('DataQualityGate: contractId must be a non-empty string');
  }
  if (!Array.isArray(contract.requiredColumns) || contract.requiredColumns.length === 0) {
    throw new TypeError('DataQualityGate: requiredColumns must be a non-empty array');
  }
  if (contract.maxErrorRate !== undefined) {
    if (typeof contract.maxErrorRate !== 'number' || !Number.isFinite(contract.maxErrorRate) || contract.maxErrorRate < 0 || contract.maxErrorRate > 1) {
      throw new RangeError('DataQualityGate: maxErrorRate must be a finite number between 0 and 1');
    }
  }
  if (contract.maxSkewMs !== undefined && (typeof contract.maxSkewMs !== 'number' || !Number.isFinite(contract.maxSkewMs) || contract.maxSkewMs < 0)) {
    throw new RangeError('DataQualityGate: maxSkewMs must be a non-negative finite number');
  }
}

function validateRecord(
  rec: unknown,
  index: number,
  contract: DataQualityContract,
  seenKeys: Set<string>,
  nowMs: number,
): QualityViolation[] {
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
    return [{ index, field: '$', code: 'INVALID_RECORD', message: 'Record must be a plain object' }];
  }
  const obj = rec as Record<string, unknown>;
  const out: QualityViolation[] = [];

  for (const col of contract.requiredColumns) {
    const val = obj[col];
    if (val === undefined || val === null || (typeof val === 'string' && !val.trim())) {
      out.push({ index, field: col, code: 'MISSING_COLUMN', message: `Required column '${col}' is missing or empty` });
    }
  }

  for (const [field, bound] of Object.entries(contract.numericBounds || {})) {
    if (obj[field] === undefined || obj[field] === null) continue;
    const raw = obj[field];
    const num = typeof raw === 'number' ? raw : Number.NaN;
    if (!Number.isFinite(num)) {
      out.push({ index, field, code: 'INVALID_NUMBER', message: `Field '${field}' must be a finite number` });
      continue;
    }
    if (bound.integerOnly && !Number.isInteger(num)) {
      out.push({ index, field, code: 'RANGE_VIOLATION', message: `Field '${field}' must be an integer` });
    }
    if (bound.min !== undefined && num < bound.min) {
      out.push({ index, field, code: 'RANGE_VIOLATION', message: `Field '${field}' (${num}) is below min ${bound.min}` });
    }
    if (bound.max !== undefined && num > bound.max) {
      out.push({ index, field, code: 'RANGE_VIOLATION', message: `Field '${field}' (${num}) exceeds max ${bound.max}` });
    }
  }

  for (const [field, allowed] of Object.entries(contract.allowedValues || {})) {
    const raw = obj[field];
    if (raw === undefined || raw === null) continue;
    if (!allowed.includes(String(raw))) {
      out.push({ index, field, code: 'ENUM_VIOLATION', message: `Field '${field}' value '${String(raw)}' is not allowed` });
    }
  }

  if (contract.uniqueKey) {
    const keyVal = obj[contract.uniqueKey];
    if (keyVal !== undefined && keyVal !== null) {
      const k = String(keyVal);
      if (seenKeys.has(k)) {
        out.push({ index, field: contract.uniqueKey, code: 'DUPLICATE_KEY', message: `Duplicate key '${k}' for '${contract.uniqueKey}'` });
      } else {
        seenKeys.add(k);
      }
    }
  }

  if (contract.freshnessField && contract.maxSkewMs !== undefined) {
    const tsRaw = obj[contract.freshnessField];
    const tsMs = typeof tsRaw === 'number' ? tsRaw : typeof tsRaw === 'string' ? Date.parse(tsRaw) : Number.NaN;
    if (!Number.isFinite(tsMs) || Math.abs(nowMs - tsMs) > contract.maxSkewMs) {
      out.push({ index, field: contract.freshnessField, code: 'STALE_TIMESTAMP', message: `Timestamp on '${contract.freshnessField}' exceeds allowed skew` });
    }
  }

  return out;
}

/** Validate a record batch against a schema/quality contract before downstream load. */
export function evaluateBatchQuality<T = Record<string, unknown>>(
  records: readonly unknown[],
  contract: DataQualityContract,
): DataQualityReport<T> {
  assertValidContract(contract);
  if (!Array.isArray(records) || records.length === 0) {
    throw new TypeError('DataQualityGate: records must be a non-empty array');
  }

  const validRecords: T[] = [];
  const quarantinedRecords: QuarantinedRecord[] = [];
  const violations: QualityViolation[] = [];
  const seenKeys = new Set<string>();
  const nowMs = contract.referenceTimeMs ?? Date.now();

  for (let i = 0; i < records.length; i += 1) {
    const rowViolations = validateRecord(records[i], i, contract, seenKeys, nowMs);
    if (rowViolations.length === 0) {
      validRecords.push(records[i] as T);
    } else {
      violations.push(...rowViolations);
      quarantinedRecords.push({ index: i, record: records[i], reasons: rowViolations.map((v) => v.message) });
    }
  }

  const errorRate = quarantinedRecords.length / records.length;
  const threshold = contract.maxErrorRate ?? 0;
  return {
    contractId: contract.contractId,
    passed: errorRate <= threshold,
    totalRecords: records.length,
    validRecords,
    quarantinedRecords,
    errorRate,
    violations,
  };
}

/** Gate a downstream sink write behind evaluateBatchQuality and wrap sink errors cleanly. */
export async function publishIfHealthy<T = Record<string, unknown>, R = unknown>(
  records: readonly unknown[],
  contract: DataQualityContract,
  downstreamSink: (cleanRecords: T[]) => Promise<R> | R,
): Promise<{ report: DataQualityReport<T>; sinkResult: R }> {
  if (typeof downstreamSink !== 'function') {
    throw new TypeError('DataQualityGate: downstreamSink must be a function');
  }
  const report = evaluateBatchQuality<T>(records, contract);
  if (!report.passed) {
    throw new DataQualityGateError(
      `Quality contract '${report.contractId}' failed: errorRate=${report.errorRate.toFixed(4)} (${report.quarantinedRecords.length}/${report.totalRecords} quarantined)`,
      report,
    );
  }
  try {
    const sinkResult = await downstreamSink(report.validRecords);
    return { report, sinkResult };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Downstream sink failed for '${report.contractId}': ${detail}`);
  }
}
