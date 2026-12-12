interface MeshAuthOptions {
    rpName: string;
    rpId: string;
    origin: string;
    serverUrl?: string;
    conditionalMediation?: boolean;
    authenticatorAttachment?: 'platform' | 'cross-platform';
}
interface StoredCredential {
    id: string;
    username: string;
    createdAt: number;
}
interface AuthResult {
    success: boolean;
    token?: string;
    error?: string;
}
interface RegistrationResponse {
    success: boolean;
    [key: string]: any;
}
interface AuthenticationResponse {
    success: boolean;
    token?: string;
    [key: string]: any;
}

declare class MeshAuth {
    private client;
    private store;
    private options;
    constructor(options?: any);
    register(username: string, displayName: string): Promise<Credential>;
    authenticate(username?: string): Promise<AuthResult>;
    static isSupported(): boolean;
    static isConditionalMediationAvailable(): Promise<boolean>;
    getCredentials(): Promise<StoredCredential[]>;
    removeCredential(credentialId: string): Promise<void>;
    /**
     * Get or create a persistent HMAC signing key stored in IndexedDB.
     * This ensures JWT tokens signed locally can be verified across sessions.
     */
    private getOrCreateSigningKey;
}

declare class EventEmitter<T extends Record<string, any>> {
    private listeners;
    on<K extends keyof T>(event: K, listener: (event: T[K]) => void): void;
    emit<K extends keyof T>(event: K, data: T[K]): void;
}

declare enum PipelineStage {
    RECEIPT = "RECEIPT",
    PARSING = "PARSING",
    MATCHING = "MATCHING",
    LOADING = "LOADING"
}
declare enum TriageSeverity {
    CRITICAL = "CRITICAL",
    HIGH = "HIGH",
    MEDIUM = "MEDIUM",
    LOW = "LOW"
}
interface DataSubmissionBatch {
    batchId: string;
    partnerId: string;
    authToken: string;
    fileName: string;
    format: 'csv' | 'json';
    content: string;
    submittedAt?: number;
}
interface RecordProcessingTrace {
    recordIndex: number;
    entityKey?: string;
    raw: any;
    parsed?: any;
    matchedEntity?: any;
    status: 'SUCCESS' | 'FAILED';
    failedStage?: PipelineStage;
    failureReason?: string;
}
interface StageMetrics {
    processed: number;
    errors: number;
}
interface PipelineTraceReport {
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
interface PartnerConfig {
    partnerId: string;
    secretToken: string;
    allowedScheduleWindows?: {
        startHour: number;
        endHour: number;
    };
}
declare class ChannelDataPipelineTraceEngine {
    private partners;
    private catalog;
    private loadedDatabase;
    /**
     * Register a partner with authorization credentials and optional submission schedule window.
     */
    registerPartner(partnerId: string, secretToken: string, allowedScheduleWindows?: {
        startHour: number;
        endHour: number;
    }): void;
    /**
     * Register reference catalog entity for master data matching (e.g., account ID, product SKU, partner code).
     */
    registerCatalogEntity(entityKey: string, metadata: Record<string, any>): void;
    /**
     * Trace an incoming data submission across receipt, parsing, matching, and database loading.
     */
    processBatch(submission: DataSubmissionBatch): Promise<PipelineTraceReport>;
    /**
     * Triage an ingestion report into structured support ticket classifications and partner responses.
     */
    triageIssue(report: PipelineTraceReport): {
        action: string;
        priority: string;
        customerNotice: string;
    };
}

type QualityViolationCode = 'INVALID_RECORD' | 'MISSING_COLUMN' | 'INVALID_NUMBER' | 'RANGE_VIOLATION' | 'ENUM_VIOLATION' | 'DUPLICATE_KEY' | 'STALE_TIMESTAMP';
interface NumericBound {
    min?: number;
    max?: number;
    integerOnly?: boolean;
}
interface DataQualityContract {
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
interface QualityViolation {
    index: number;
    field: string;
    code: QualityViolationCode;
    message: string;
}
interface QuarantinedRecord<T = unknown> {
    index: number;
    record: T;
    reasons: string[];
}
interface DataQualityReport<T = Record<string, unknown>> {
    contractId: string;
    passed: boolean;
    totalRecords: number;
    validRecords: T[];
    quarantinedRecords: QuarantinedRecord[];
    errorRate: number;
    violations: QualityViolation[];
}
declare class DataQualityGateError extends Error {
    readonly report: DataQualityReport<any>;
    constructor(message: string, report: DataQualityReport<any>);
}
/** Validate a record batch against a schema/quality contract before downstream load. */
declare function evaluateBatchQuality<T = Record<string, unknown>>(records: readonly unknown[], contract: DataQualityContract): DataQualityReport<T>;
/** Gate a downstream sink write behind evaluateBatchQuality and wrap sink errors cleanly. */
declare function publishIfHealthy<T = Record<string, unknown>, R = unknown>(records: readonly unknown[], contract: DataQualityContract, downstreamSink: (cleanRecords: T[]) => Promise<R> | R): Promise<{
    report: DataQualityReport<T>;
    sinkResult: R;
}>;

type RubricCheckKind = 'mechanical' | 'non_mechanical';
type AuthRubricCheckId = 'rp_id_format' | 'origin_https_norm' | 'timestamp_bounds' | 'metadata_defaults' | 'credential_integrity';
interface RubricCheck {
    id: AuthRubricCheckId;
    weight: number;
    threshold: number;
    kind: RubricCheckKind;
    description: string;
}
interface RubricConfig {
    version: string;
    passThreshold: number;
    checks: RubricCheck[];
}
interface AuthOutputArtifact {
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
interface CheckEvaluation {
    id: AuthRubricCheckId;
    kind: RubricCheckKind;
    weight: number;
    passed: boolean;
    earned: number;
    reason?: string;
}
interface VerifyResult {
    score: number;
    maxScore: number;
    threshold: number;
    passed: boolean;
    checks: CheckEvaluation[];
    nonMechanicalFaults: string[];
    humanReport: string[];
}
interface RepairResult {
    artifact: AuthOutputArtifact;
    repairedFields: string[];
}
interface LedgerEntry {
    round: number;
    score: number;
    passed: boolean;
    repairedFields: string[];
    nonMechanicalFaults: string[];
    timestamp: string;
}
interface VerifyLoopOptions {
    rubric?: RubricConfig;
    rubricPath?: string;
    ledgerPath?: string;
    maxRounds?: number;
}
interface LoopResult {
    initialScore: number;
    finalScore: number;
    passed: boolean;
    roundsExecuted: number;
    artifact: AuthOutputArtifact;
    finalVerification: VerifyResult;
    ledger: LedgerEntry[];
}
declare class VerifyRepairError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
declare const MAX_SESSION_TTL_MS = 86400000;
declare const DEFAULT_RUBRIC: RubricConfig;
declare function validateRubric(raw: unknown): RubricConfig;
declare function loadRubric(rubricPath?: string): Promise<RubricConfig>;
declare function verifyAuthArtifact(artifact: AuthOutputArtifact, rubric?: RubricConfig): VerifyResult;
declare function repairAuthArtifact(artifact: AuthOutputArtifact): RepairResult;
declare function verifyAndRepairAuthLoop(artifact: AuthOutputArtifact, options?: VerifyLoopOptions): Promise<LoopResult>;

type PipelineRubricKind = 'mechanical' | 'non_mechanical';
type PipelineRubricCheckId = 'batch_ids_trimmed' | 'record_counts_consistent' | 'severity_normalized' | 'traces_array_present' | 'identity_and_explanation_present';
interface PipelineRubricCheck {
    id: PipelineRubricCheckId;
    weight: number;
    threshold: number;
    kind: PipelineRubricKind;
    description: string;
}
interface PipelineRubricConfig {
    version: string;
    passThreshold: number;
    maxRounds?: number;
    checks: PipelineRubricCheck[];
}
interface PipelineCheckEvaluation {
    id: PipelineRubricCheckId;
    kind: PipelineRubricKind;
    weight: number;
    passed: boolean;
    earned: number;
    reason?: string;
}
interface PipelineVerifyResult {
    score: number;
    maxScore: number;
    threshold: number;
    passed: boolean;
    checks: PipelineCheckEvaluation[];
    nonMechanicalFaults: string[];
    humanReport: string[];
}
interface PipelineRepairResult {
    artifact: Record<string, unknown>;
    repairedFields: string[];
}
interface PipelineLedgerEntry {
    round: number;
    score: number;
    passed: boolean;
    repairedFields: string[];
    nonMechanicalFaults: string[];
    timestamp: string;
}
interface PipelineVerifyLoopOptions {
    rubric?: PipelineRubricConfig;
    rubricPath?: string;
    ledgerPath?: string;
    maxRounds?: number;
}
interface PipelineLoopResult {
    initialScore: number;
    finalScore: number;
    passed: boolean;
    roundsExecuted: number;
    finalArtifact: Record<string, unknown>;
    nonMechanicalFaults: string[];
    humanReport: string[];
    ledger: PipelineLedgerEntry[];
}
declare function loadPipelineRubric(rubricPath?: string): Promise<PipelineRubricConfig>;
declare function verifyPipelineTraceReport(report: unknown, rubric?: PipelineRubricConfig): PipelineVerifyResult;
declare function repairPipelineTraceReport(report: unknown): PipelineRepairResult;
declare function verifyAndRepairPipelineLoop(report: unknown, options?: PipelineVerifyLoopOptions): Promise<PipelineLoopResult>;

declare class SdkEventAttributionError extends Error {
    constructor(message: string);
}
interface TelemetryEventInput {
    eventId: string;
    eventType: string;
    anonymousId?: string;
    userId?: string;
    channel: string;
    timestampMs: number;
    amountCents?: number;
    properties?: Record<string, unknown>;
}
interface AttributionConfig {
    nowMs: number;
    maxClockSkewMs?: number;
    allowedChannels?: readonly string[];
    seenEventIds?: Set<string>;
}
interface AttributedEventRecord {
    eventId: string;
    eventType: string;
    identityKey: string;
    anonymousId?: string;
    userId?: string;
    channel: string;
    timestampMs: number;
    amountCents: number;
}
interface RejectedEventRecord {
    index: number;
    eventId: string;
    reason: string;
}
interface IngestionReport {
    totalReceived: number;
    accepted: AttributedEventRecord[];
    duplicateCount: number;
    rejected: RejectedEventRecord[];
    acceptedRevenueCents: number;
}
interface AttributionBenchmarkResult {
    totalCases: number;
    baselineMatched: number;
    gatedMatched: number;
    baselineAccuracy: number;
    gatedAccuracy: number;
}
declare function ingestCustomerEvents(events: readonly TelemetryEventInput[], config: AttributionConfig): IngestionReport;
declare function flushAttributedBatch<T>(events: readonly TelemetryEventInput[], config: AttributionConfig, sinkFn: (accepted: AttributedEventRecord[]) => Promise<T>): Promise<{
    report: IngestionReport;
    sinkResult: T | null;
}>;
declare function runSdkAttributionBenchmark(): AttributionBenchmarkResult;

export { type AttributedEventRecord, type AttributionBenchmarkResult, type AttributionConfig, type AuthOutputArtifact, type AuthResult, type AuthRubricCheckId, type AuthenticationResponse, ChannelDataPipelineTraceEngine, type CheckEvaluation, DEFAULT_RUBRIC, type DataQualityContract, DataQualityGateError, type DataQualityReport, type DataSubmissionBatch, EventEmitter, type IngestionReport, type LedgerEntry, type LoopResult, MAX_SESSION_TTL_MS, MeshAuth, type MeshAuthOptions, type NumericBound, type PartnerConfig, type PipelineCheckEvaluation, type PipelineLedgerEntry, type PipelineLoopResult, type PipelineRepairResult, type PipelineRubricCheck, type PipelineRubricCheckId, type PipelineRubricConfig, type PipelineRubricKind, PipelineStage, type PipelineTraceReport, type PipelineVerifyLoopOptions, type PipelineVerifyResult, type QualityViolation, type QualityViolationCode, type QuarantinedRecord, type RecordProcessingTrace, type RegistrationResponse, type RejectedEventRecord, type RepairResult, type RubricCheck, type RubricCheckKind, type RubricConfig, SdkEventAttributionError, type StageMetrics, type StoredCredential, type TelemetryEventInput, TriageSeverity, type VerifyLoopOptions, VerifyRepairError, type VerifyResult, evaluateBatchQuality, flushAttributedBatch, ingestCustomerEvents, loadPipelineRubric, loadRubric, publishIfHealthy, repairAuthArtifact, repairPipelineTraceReport, runSdkAttributionBenchmark, validateRubric, verifyAndRepairAuthLoop, verifyAndRepairPipelineLoop, verifyAuthArtifact, verifyPipelineTraceReport };
