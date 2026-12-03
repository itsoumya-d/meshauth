// Copyright (c) 2024-2026 Soumya Debnath. All Rights Reserved.
// Licensed under the Business Source License 1.1 (BSL 1.1).

export type PipelineRubricKind = 'mechanical' | 'non_mechanical';
export type PipelineRubricCheckId =
  | 'batch_ids_trimmed'
  | 'record_counts_consistent'
  | 'severity_normalized'
  | 'traces_array_present'
  | 'identity_and_explanation_present';

export interface PipelineRubricCheck {
  id: PipelineRubricCheckId;
  weight: number;
  threshold: number;
  kind: PipelineRubricKind;
  description: string;
}

export interface PipelineRubricConfig {
  version: string;
  passThreshold: number;
  maxRounds?: number;
  checks: PipelineRubricCheck[];
}

export interface PipelineCheckEvaluation {
  id: PipelineRubricCheckId;
  kind: PipelineRubricKind;
  weight: number;
  passed: boolean;
  earned: number;
  reason?: string;
}

export interface PipelineVerifyResult {
  score: number;
  maxScore: number;
  threshold: number;
  passed: boolean;
  checks: PipelineCheckEvaluation[];
  nonMechanicalFaults: string[];
  humanReport: string[];
}

export interface PipelineRepairResult {
  artifact: Record<string, unknown>;
  repairedFields: string[];
}

export interface PipelineLedgerEntry {
  round: number;
  score: number;
  passed: boolean;
  repairedFields: string[];
  nonMechanicalFaults: string[];
  timestamp: string;
}

export interface PipelineVerifyLoopOptions {
  rubric?: PipelineRubricConfig;
  rubricPath?: string;
  ledgerPath?: string;
  maxRounds?: number;
}

export interface PipelineLoopResult {
  initialScore: number;
  finalScore: number;
  passed: boolean;
  roundsExecuted: number;
  finalArtifact: Record<string, unknown>;
  nonMechanicalFaults: string[];
  humanReport: string[];
  ledger: PipelineLedgerEntry[];
}

const DEFAULT_PIPELINE_RUBRIC: PipelineRubricConfig = {
  version: '1.0.0',
  passThreshold: 80,
  maxRounds: 3,
  checks: [
    {
      id: 'batch_ids_trimmed',
      weight: 15,
      threshold: 1,
      kind: 'mechanical',
      description: 'batchId, partnerId, and fileName have no leading or trailing whitespace',
    },
    {
      id: 'record_counts_consistent',
      weight: 20,
      threshold: 1,
      kind: 'mechanical',
      description: 'totalRecords, successfulRecords, and failedRecords are non-negative integers matching traces',
    },
    {
      id: 'severity_normalized',
      weight: 20,
      threshold: 1,
      kind: 'mechanical',
      description: 'triageSeverity is canonical uppercase CRITICAL, HIGH, MEDIUM, or LOW',
    },
    {
      id: 'traces_array_present',
      weight: 20,
      threshold: 1,
      kind: 'mechanical',
      description: 'traces array and all 4 PipelineStage stageBreakdown entries are present',
    },
    {
      id: 'identity_and_explanation_present',
      weight: 25,
      threshold: 1,
      kind: 'non_mechanical',
      description: 'batchId, partnerId, and customerExplanation are non-empty human-verifiable strings',
    },
  ],
};

const VALID_SEVERITIES = new Set(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']);
const PIPELINE_STAGES = ['RECEIPT', 'PARSING', 'MATCHING', 'LOADING'];

function validateRubric(rubric: PipelineRubricConfig): void {
  if (!rubric || !Array.isArray(rubric.checks)) {
    throw new Error('Invalid pipeline rubric: checks array required');
  }
  const total = rubric.checks.reduce((acc, c) => acc + c.weight, 0);
  if (total !== 100) {
    throw new Error(`Invalid pipeline rubric: weights must sum to 100 (got ${total})`);
  }
}

export async function loadPipelineRubric(rubricPath?: string): Promise<PipelineRubricConfig> {
  if (!rubricPath) return DEFAULT_PIPELINE_RUBRIC;
  const fsMod = 'node:fs/promises';
  const fs = (await import(/* @vite-ignore */ fsMod)) as {
    readFile(p: string, enc: string): Promise<string>;
  };
  const raw = await fs.readFile(rubricPath, 'utf-8');
  const parsed = JSON.parse(raw) as PipelineRubricConfig;
  validateRubric(parsed);
  return parsed;
}

function evalCheck(id: PipelineRubricCheckId, report: Record<string, unknown>): [boolean, string] {
  if (id === 'batch_ids_trimmed') {
    for (const k of ['batchId', 'partnerId', 'fileName']) {
      const v = report[k];
      if (typeof v !== 'string' || v !== v.trim()) {
        return [false, `${k} contains untrimmed whitespace or is missing`];
      }
    }
    return [true, 'identifiers trimmed'];
  }

  if (id === 'record_counts_consistent') {
    const total = report.totalRecords;
    const ok = report.successfulRecords;
    const fail = report.failedRecords;
    if (!Number.isInteger(total) || !Number.isInteger(ok) || !Number.isInteger(fail)) {
      return [false, 'counts must be integers'];
    }
    if ((total as number) < 0 || (ok as number) < 0 || (fail as number) < 0) {
      return [false, 'counts must be non-negative'];
    }
    if ((total as number) !== (ok as number) + (fail as number)) {
      return [false, 'totalRecords does not equal successfulRecords + failedRecords'];
    }
    if (Array.isArray(report.traces) && report.traces.length !== (total as number)) {
      return [false, 'totalRecords does not match traces.length'];
    }
    return [true, 'record counts consistent'];
  }

  if (id === 'severity_normalized') {
    const sev = report.triageSeverity;
    if (typeof sev === 'string' && VALID_SEVERITIES.has(sev)) {
      return [true, 'triageSeverity canonical'];
    }
    return [false, `triageSeverity '${String(sev)}' must be uppercase CRITICAL/HIGH/MEDIUM/LOW`];
  }

  if (id === 'traces_array_present') {
    if (!Array.isArray(report.traces)) {
      return [false, 'traces array missing'];
    }
    const sb = report.stageBreakdown as Record<string, unknown> | undefined;
    if (!sb || typeof sb !== 'object' || Array.isArray(sb)) {
      return [false, 'stageBreakdown object missing'];
    }
    for (const st of PIPELINE_STAGES) {
      if (!sb[st] || typeof sb[st] !== 'object') {
        return [false, `stageBreakdown.${st} missing`];
      }
    }
    return [true, 'traces and stageBreakdown complete'];
  }

  if (id === 'identity_and_explanation_present') {
    const b = typeof report.batchId === 'string' ? report.batchId.trim() : '';
    const p = typeof report.partnerId === 'string' ? report.partnerId.trim() : '';
    const exp = typeof report.customerExplanation === 'string' ? report.customerExplanation.trim() : '';
    if (!b || !p || !exp) {
      return [false, 'batchId, partnerId, and customerExplanation require human input'];
    }
    return [true, 'identity and explanation present'];
  }

  return [false, `unknown rubric check: ${id}`];
}

export function verifyPipelineTraceReport(
  report: unknown,
  rubric: PipelineRubricConfig = DEFAULT_PIPELINE_RUBRIC
): PipelineVerifyResult {
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    throw new Error('PipelineTraceReport payload must be a JSON object');
  }
  validateRubric(rubric);
  const obj = report as Record<string, unknown>;
  const checks: PipelineCheckEvaluation[] = [];
  const nonMechanicalFaults: string[] = [];
  const humanReport: string[] = [];
  let score = 0;

  for (const check of rubric.checks) {
    const [passed, reason] = evalCheck(check.id, obj);
    const earned = passed ? check.weight : 0;
    score += earned;
    checks.push({
      id: check.id,
      kind: check.kind,
      weight: check.weight,
      passed,
      earned,
      reason: passed ? undefined : reason,
    });
    if (!passed && check.kind === 'non_mechanical') {
      nonMechanicalFaults.push(check.id);
      humanReport.push(`${check.id}: ${reason}`);
    }
  }

  return {
    score,
    maxScore: 100,
    threshold: rubric.passThreshold,
    passed: score >= rubric.passThreshold,
    checks,
    nonMechanicalFaults,
    humanReport,
  };
}

export function repairPipelineTraceReport(report: unknown): PipelineRepairResult {
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    throw new Error('PipelineTraceReport payload must be a JSON object');
  }
  const copy = JSON.parse(JSON.stringify(report)) as Record<string, unknown>;
  const repairedFields: string[] = [];

  for (const k of ['batchId', 'partnerId', 'fileName']) {
    if (typeof copy[k] === 'string') {
      const trimmed = (copy[k] as string).trim();
      if (trimmed !== copy[k]) {
        copy[k] = trimmed;
        repairedFields.push(k);
      }
    }
  }

  if (typeof copy.triageSeverity === 'string') {
    const norm = copy.triageSeverity.trim().toUpperCase();
    if (VALID_SEVERITIES.has(norm) && norm !== copy.triageSeverity) {
      copy.triageSeverity = norm;
      repairedFields.push('triageSeverity');
    }
  }

  if (!Array.isArray(copy.traces)) {
    copy.traces = [];
    repairedFields.push('traces');
  }

  if (!copy.stageBreakdown || typeof copy.stageBreakdown !== 'object' || Array.isArray(copy.stageBreakdown)) {
    copy.stageBreakdown = {};
    repairedFields.push('stageBreakdown');
  }
  const sb = copy.stageBreakdown as Record<string, unknown>;
  for (const st of PIPELINE_STAGES) {
    if (!sb[st] || typeof sb[st] !== 'object') {
      sb[st] = { processed: 0, errors: 0 };
      if (!repairedFields.includes('stageBreakdown')) {
        repairedFields.push('stageBreakdown');
      }
    }
  }

  const traces = copy.traces as Array<Record<string, unknown>>;
  const sucRaw = Number.isInteger(copy.successfulRecords) && (copy.successfulRecords as number) >= 0
    ? (copy.successfulRecords as number)
    : traces.filter((t) => t && t.status === 'SUCCESS').length;
  const failRaw = Number.isInteger(copy.failedRecords) && (copy.failedRecords as number) >= 0
    ? (copy.failedRecords as number)
    : Math.max(0, traces.length - sucRaw);
  const totalFixed = traces.length > 0 ? traces.length : sucRaw + failRaw;

  if (copy.successfulRecords !== sucRaw) {
    copy.successfulRecords = sucRaw;
    repairedFields.push('successfulRecords');
  }
  if (copy.failedRecords !== failRaw) {
    copy.failedRecords = failRaw;
    repairedFields.push('failedRecords');
  }
  if (copy.totalRecords !== totalFixed) {
    copy.totalRecords = totalFixed;
    repairedFields.push('totalRecords');
  }

  return { artifact: copy, repairedFields };
}

export async function verifyAndRepairPipelineLoop(
  report: unknown,
  options: PipelineVerifyLoopOptions = {}
): Promise<PipelineLoopResult> {
  const rubric = options.rubric ?? (await loadPipelineRubric(options.rubricPath));
  validateRubric(rubric);
  const maxRounds = Math.min(3, Math.max(1, options.maxRounds ?? rubric.maxRounds ?? 3));

  let current = JSON.parse(JSON.stringify(report)) as Record<string, unknown>;
  let evalRes = verifyPipelineTraceReport(current, rubric);
  const initialScore = evalRes.score;
  const ledger: PipelineLedgerEntry[] = [];
  let roundsExecuted = 0;

  while (!evalRes.passed && roundsExecuted < maxRounds) {
    const repaired = repairPipelineTraceReport(current);
    if (repaired.repairedFields.length === 0) {
      break;
    }
    roundsExecuted += 1;
    current = repaired.artifact;
    evalRes = verifyPipelineTraceReport(current, rubric);
    ledger.push({
      round: roundsExecuted,
      score: evalRes.score,
      passed: evalRes.passed,
      repairedFields: repaired.repairedFields,
      nonMechanicalFaults: evalRes.nonMechanicalFaults,
      timestamp: new Date().toISOString(),
    });
  }

  if (options.ledgerPath && ledger.length > 0) {
    const fsMod = 'node:fs/promises';
    const pathMod = 'node:path';
    const fs = (await import(/* @vite-ignore */ fsMod)) as {
      mkdir(p: string, opts: { recursive: boolean }): Promise<void>;
      appendFile(p: string, data: string, enc: string): Promise<void>;
    };
    const path = (await import(/* @vite-ignore */ pathMod)) as { dirname(p: string): string };
    await fs.mkdir(path.dirname(options.ledgerPath), { recursive: true });
    await fs.appendFile(options.ledgerPath, ledger.map((l) => JSON.stringify(l)).join('\n') + '\n', 'utf-8');
  }

  return {
    initialScore,
    finalScore: evalRes.score,
    passed: evalRes.passed,
    roundsExecuted,
    finalArtifact: current,
    nonMechanicalFaults: evalRes.nonMechanicalFaults,
    humanReport: evalRes.humanReport,
    ledger,
  };
}
