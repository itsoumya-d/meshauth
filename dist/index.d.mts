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

export { type AuthResult, type AuthenticationResponse, ChannelDataPipelineTraceEngine, type DataSubmissionBatch, EventEmitter, MeshAuth, type MeshAuthOptions, type PartnerConfig, PipelineStage, type PipelineTraceReport, type RecordProcessingTrace, type RegistrationResponse, type StageMetrics, type StoredCredential, TriageSeverity };
