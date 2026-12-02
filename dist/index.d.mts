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

export { type AuthResult, type AuthenticationResponse, ChannelDataPipelineTraceEngine, type DataQualityContract, DataQualityGateError, type DataQualityReport, type DataSubmissionBatch, EventEmitter, MeshAuth, type MeshAuthOptions, type NumericBound, type PartnerConfig, PipelineStage, type PipelineTraceReport, type QualityViolation, type QualityViolationCode, type QuarantinedRecord, type RecordProcessingTrace, type RegistrationResponse, type StageMetrics, type StoredCredential, TriageSeverity, evaluateBatchQuality, publishIfHealthy };
