// Copyright (c) 2024-2026 Soumya Debnath. All Rights Reserved.
// Licensed under the Business Source License 1.1 (BSL 1.1).

export type RubricCheckKind = 'mechanical' | 'non_mechanical';
export type AuthRubricCheckId =
  | 'rp_id_format'
  | 'origin_https_norm'
  | 'timestamp_bounds'
  | 'metadata_defaults'
  | 'credential_integrity';

export interface RubricCheck {
  id: AuthRubricCheckId;
  weight: number;
  threshold: number;
  kind: RubricCheckKind;
  description: string;
}

export interface RubricConfig {
  version: string;
  passThreshold: number;
  checks: RubricCheck[];
}

export interface AuthOutputArtifact {
  success: boolean;
  credentialId: string;
  username: string;
  rpId: string;
  origin: string;
  createdAt: number;
  expiresAt: number;
  token?: string;
  scopes?: string[];
  metadata?: Record<string, unknown>;
}

export interface CheckEvaluation {
  id: AuthRubricCheckId;
  kind: RubricCheckKind;
  weight: number;
  passed: boolean;
  earned: number;
  reason?: string;
}

export interface VerifyResult {
  score: number;
  maxScore: number;
  threshold: number;
  passed: boolean;
  checks: CheckEvaluation[];
  nonMechanicalFaults: string[];
  humanReport: string[];
}

export interface RepairResult {
  artifact: AuthOutputArtifact;
  repairedFields: string[];
}

export interface LedgerEntry {
  round: number;
  score: number;
  passed: boolean;
  repairedFields: string[];
  nonMechanicalFaults: string[];
  timestamp: string;
}

export interface VerifyLoopOptions {
  rubric?: RubricConfig;
  rubricPath?: string;
  ledgerPath?: string;
  maxRounds?: number;
}

export interface LoopResult {
  initialScore: number;
  finalScore: number;
  passed: boolean;
  roundsExecuted: number;
  artifact: AuthOutputArtifact;
  finalVerification: VerifyResult;
  ledger: LedgerEntry[];
}

export class VerifyRepairError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'VerifyRepairError';
    this.code = code;
  }
}

export const MAX_SESSION_TTL_MS = 86_400_000;
export const DEFAULT_RUBRIC: RubricConfig = {
  version: '1.0.0',
  passThreshold: 80,
  checks: [
    { id: 'rp_id_format', weight: 20, threshold: 1, kind: 'mechanical', description: 'rpId lowercase domain matching ^[a-z0-9.-]+$' },
    { id: 'origin_https_norm', weight: 15, threshold: 1, kind: 'mechanical', description: 'origin trimmed lowercase https:// URL without trailing slash' },
    { id: 'timestamp_bounds', weight: 25, threshold: 1, kind: 'mechanical', description: 'createdAt > 0 finite integer, expiresAt >= createdAt, TTL <= 86400000 ms' },
    { id: 'metadata_defaults', weight: 15, threshold: 1, kind: 'mechanical', description: 'scopes array present, metadata plain object, username trimmed' },
    { id: 'credential_integrity', weight: 25, threshold: 1, kind: 'non_mechanical', description: 'non-empty credentialId, non-empty username, valid 3-part token if success' },
  ],
};

const RP_RE = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;
const ORIGIN_RE = /^https:\/\/[a-z0-9.-]+(?::\d+)?$/;
const TOKEN_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export function validateRubric(raw: unknown): RubricConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new VerifyRepairError('INVALID_RUBRIC', 'Rubric must be a JSON object');
  }
  const obj = raw as Record<string, unknown>;
  const checks = obj.checks;
  const passThreshold = obj.passThreshold;
  if (!Array.isArray(checks) || checks.length === 0) {
    throw new VerifyRepairError('INVALID_RUBRIC', 'Rubric must define non-empty checks array');
  }
  if (typeof passThreshold !== 'number' || passThreshold < 0 || passThreshold > 100) {
    throw new VerifyRepairError('INVALID_RUBRIC', 'passThreshold must be between 0 and 100');
  }
  let sum = 0;
  for (const c of checks) {
    if (!c || typeof c !== 'object' || typeof (c as RubricCheck).weight !== 'number' || (c as RubricCheck).weight <= 0) {
      throw new VerifyRepairError('INVALID_RUBRIC', 'Each rubric check requires positive weight');
    }
    sum += (c as RubricCheck).weight;
  }
  if (sum !== 100) {
    throw new VerifyRepairError('INVALID_RUBRIC', `Rubric check weights must sum to 100 (got ${sum})`);
  }
  return obj as unknown as RubricConfig;
}

export async function loadRubric(rubricPath?: string): Promise<RubricConfig> {
  if (!rubricPath) return DEFAULT_RUBRIC;
  const fsMod = 'node:fs/promises';
  let text: string;
  try {
    const fs = (await import(fsMod)) as { readFile: (p: string, enc: string) => Promise<string> };
    text = await fs.readFile(rubricPath, 'utf-8');
  } catch (err) {
    throw new VerifyRepairError('RUBRIC_LOAD_ERROR', `Failed reading rubric at ${rubricPath}: ${err instanceof Error ? err.message : String(err)}`);
  }
  try {
    return validateRubric(JSON.parse(text));
  } catch (err) {
    if (err instanceof VerifyRepairError) throw err;
    throw new VerifyRepairError('INVALID_RUBRIC', `Malformed rubric JSON at ${rubricPath}`);
  }
}

function assertArtifactObject(artifact: unknown): Record<string, unknown> {
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) {
    throw new VerifyRepairError('INVALID_ARTIFACT', 'Auth output artifact must be a plain object');
  }
  return artifact as Record<string, unknown>;
}

export function verifyAuthArtifact(artifact: AuthOutputArtifact, rubric: RubricConfig = DEFAULT_RUBRIC): VerifyResult {
  assertArtifactObject(artifact);
  const cfg = validateRubric(rubric);
  const checks: CheckEvaluation[] = [];
  const nonMechanicalFaults: string[] = [];
  const humanReport: string[] = [];
  let score = 0;

  for (const check of cfg.checks) {
    let passed = false;
    let reason: string | undefined;

    if (check.id === 'rp_id_format') {
      passed = typeof artifact.rpId === 'string' && RP_RE.test(artifact.rpId) && artifact.rpId === artifact.rpId.trim().toLowerCase();
      if (!passed) reason = `Invalid rpId format: ${String(artifact.rpId)}`;
    } else if (check.id === 'origin_https_norm') {
      passed = typeof artifact.origin === 'string' && ORIGIN_RE.test(artifact.origin);
      if (!passed) reason = `Origin must be trimmed lowercase https:// URL without trailing slash: ${String(artifact.origin)}`;
    } else if (check.id === 'timestamp_bounds') {
      const cOk = typeof artifact.createdAt === 'number' && Number.isFinite(artifact.createdAt) && artifact.createdAt > 0;
      const eOk = typeof artifact.expiresAt === 'number' && Number.isFinite(artifact.expiresAt) && artifact.expiresAt >= artifact.createdAt;
      const ttlOk = cOk && eOk && artifact.expiresAt - artifact.createdAt <= MAX_SESSION_TTL_MS;
      passed = ttlOk;
      if (!passed) reason = `Invalid timestamp bounds (createdAt=${String(artifact.createdAt)}, expiresAt=${String(artifact.expiresAt)})`;
    } else if (check.id === 'metadata_defaults') {
      const userTrim = typeof artifact.username === 'string' && artifact.username === artifact.username.trim();
      const scopesOk = Array.isArray(artifact.scopes);
      const metaOk = Boolean(artifact.metadata) && typeof artifact.metadata === 'object' && !Array.isArray(artifact.metadata);
      passed = userTrim && scopesOk && metaOk;
      if (!passed) reason = 'Username whitespace or missing scopes/metadata container';
    } else if (check.id === 'credential_integrity') {
      const credOk = typeof artifact.credentialId === 'string' && artifact.credentialId.trim().length > 0;
      const userOk = typeof artifact.username === 'string' && artifact.username.trim().length > 0;
      const tokOk = artifact.success !== true || (typeof artifact.token === 'string' && TOKEN_RE.test(artifact.token));
      passed = credOk && userOk && tokOk;
      if (!passed) {
        const faults: string[] = [];
        if (!credOk) faults.push('credentialId is missing or empty (cannot be invented)');
        if (!userOk) faults.push('username is missing or empty (cannot be invented)');
        if (!tokOk) faults.push('token is missing or invalid 3-part base64url JWT (cannot fabricate signature)');
        reason = faults.join('; ');
        nonMechanicalFaults.push(...faults);
        humanReport.push(...faults);
      }
    }

    const earned = passed ? check.weight : 0;
    score += earned;
    checks.push({ id: check.id, kind: check.kind, weight: check.weight, passed, earned, reason });
  }

  return {
    score,
    maxScore: 100,
    threshold: cfg.passThreshold,
    passed: score >= cfg.passThreshold && nonMechanicalFaults.length === 0,
    checks,
    nonMechanicalFaults,
    humanReport,
  };
}

export function repairAuthArtifact(artifact: AuthOutputArtifact): RepairResult {
  assertArtifactObject(artifact);
  const next: AuthOutputArtifact = { ...artifact };
  const repairedFields: string[] = [];

  if (typeof next.rpId === 'string') {
    const cleanRp = next.rpId.trim().toLowerCase();
    if (cleanRp !== next.rpId) {
      next.rpId = cleanRp;
      repairedFields.push('rpId');
    }
  }
  if (typeof next.origin === 'string') {
    const cleanOrigin = next.origin.trim().toLowerCase().replace(/\/+$/, '');
    if (cleanOrigin !== next.origin) {
      next.origin = cleanOrigin;
      repairedFields.push('origin');
    }
  }
  if (typeof next.username === 'string' && next.username.trim() !== next.username) {
    next.username = next.username.trim();
    repairedFields.push('username');
  }

  const nowMs = Date.now();
  let created = typeof next.createdAt === 'number' && Number.isFinite(next.createdAt) && next.createdAt > 0 ? Math.trunc(next.createdAt) : nowMs;
  let expires = typeof next.expiresAt === 'number' && Number.isFinite(next.expiresAt) && next.expiresAt > 0 ? Math.trunc(next.expiresAt) : created + 3_600_000;
  if (expires < created) {
    const tmp = created;
    created = expires;
    expires = tmp;
  }
  if (expires - created > MAX_SESSION_TTL_MS) {
    expires = created + MAX_SESSION_TTL_MS;
  }
  if (created !== next.createdAt) {
    next.createdAt = created;
    repairedFields.push('createdAt');
  }
  if (expires !== next.expiresAt) {
    next.expiresAt = expires;
    repairedFields.push('expiresAt');
  }
  if (!Array.isArray(next.scopes)) {
    next.scopes = [];
    repairedFields.push('scopes');
  }
  if (!next.metadata || typeof next.metadata !== 'object' || Array.isArray(next.metadata)) {
    next.metadata = {};
    repairedFields.push('metadata');
  }

  return { artifact: next, repairedFields };
}

export async function verifyAndRepairAuthLoop(
  artifact: AuthOutputArtifact,
  options: VerifyLoopOptions = {},
): Promise<LoopResult> {
  assertArtifactObject(artifact);
  const rubric = options.rubric ?? (await loadRubric(options.rubricPath));
  const maxRounds = Math.min(Math.max(1, Math.trunc(options.maxRounds ?? 3)), 3);

  let current: AuthOutputArtifact = { ...artifact };
  let verification = verifyAuthArtifact(current, rubric);
  const initialScore = verification.score;
  const ledger: LedgerEntry[] = [];
  let roundsExecuted = 0;

  for (let round = 1; round <= maxRounds; round++) {
    if (verification.passed) break;
    const { artifact: repaired, repairedFields } = repairAuthArtifact(current);
    current = repaired;
    verification = verifyAuthArtifact(current, rubric);
    roundsExecuted = round;
    ledger.push({
      round,
      score: verification.score,
      passed: verification.passed,
      repairedFields,
      nonMechanicalFaults: verification.nonMechanicalFaults,
      timestamp: new Date().toISOString(),
    });
    if (repairedFields.length === 0) break;
  }

  if (options.ledgerPath && ledger.length > 0) {
    const fsMod = 'node:fs/promises';
    const pathMod = 'node:path';
    const fs = (await import(fsMod)) as { mkdir: (p: string, opts: { recursive: boolean }) => Promise<void>; appendFile: (p: string, data: string, enc: string) => Promise<void> };
    const path = (await import(pathMod)) as { dirname: (p: string) => string };
    await fs.mkdir(path.dirname(options.ledgerPath), { recursive: true });
    await fs.appendFile(options.ledgerPath, ledger.map((e) => JSON.stringify(e)).join('\n') + '\n', 'utf-8');
  }

  return {
    initialScore,
    finalScore: verification.score,
    passed: verification.passed,
    roundsExecuted,
    artifact: current,
    finalVerification: verification,
    ledger,
  };
}
