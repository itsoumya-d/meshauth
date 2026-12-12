"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  ChannelDataPipelineTraceEngine: () => ChannelDataPipelineTraceEngine,
  DEFAULT_RUBRIC: () => DEFAULT_RUBRIC,
  DataQualityGateError: () => DataQualityGateError,
  EventEmitter: () => EventEmitter,
  MAX_SESSION_TTL_MS: () => MAX_SESSION_TTL_MS,
  MeshAuth: () => MeshAuth,
  PipelineStage: () => PipelineStage,
  SdkEventAttributionError: () => SdkEventAttributionError,
  TriageSeverity: () => TriageSeverity,
  VerifyRepairError: () => VerifyRepairError,
  evaluateBatchQuality: () => evaluateBatchQuality,
  flushAttributedBatch: () => flushAttributedBatch,
  ingestCustomerEvents: () => ingestCustomerEvents,
  loadPipelineRubric: () => loadPipelineRubric,
  loadRubric: () => loadRubric,
  publishIfHealthy: () => publishIfHealthy,
  repairAuthArtifact: () => repairAuthArtifact,
  repairPipelineTraceReport: () => repairPipelineTraceReport,
  runSdkAttributionBenchmark: () => runSdkAttributionBenchmark,
  validateRubric: () => validateRubric,
  verifyAndRepairAuthLoop: () => verifyAndRepairAuthLoop,
  verifyAndRepairPipelineLoop: () => verifyAndRepairPipelineLoop,
  verifyAuthArtifact: () => verifyAuthArtifact,
  verifyPipelineTraceReport: () => verifyPipelineTraceReport
});
module.exports = __toCommonJS(index_exports);

// src/license-validator.ts
var LicenseValidator = class {
  static AUTHOR = "Soumya Debnath";
  static CONTACT = "soumyadebnath1619@gmail.com";
  static validate(options) {
    const key = options?.licenseKey || (typeof process !== "undefined" ? process.env.COMMERCIAL_LICENSE_KEY : void 0);
    const isDev = typeof window !== "undefined" ? window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" : typeof process !== "undefined" && process.env.NODE_ENV !== "production";
    if (isDev || options?.allowEval) {
      return true;
    }
    if (!key || !key.startsWith("BSL11-")) {
      console.warn(`
================================================================================
\u{1F512} COMMERCIAL USE WARNING \u2014 BUSINESS SOURCE LICENSE 1.1 REQUIRED
Product: MESHAUTH | Copyright (c) 2024-2026 Soumya Debnath

Production use of this software requires a valid paid commercial license key.
Unlicensed commercial deployment constitutes copyright infringement under DMCA \xA7 1201.

Purchase a commercial license key:
\u{1F4E7} Email: soumyadebnath1619@gmail.com | \u{1F4DE} Phone: +91 7031648617
================================================================================
      `);
      return false;
    }
    return true;
  }
};

// src/challenge.ts
var ChallengeManager = class {
  static generateChallenge() {
    const randomBytes = new Uint8Array(32);
    crypto.getRandomValues(randomBytes);
    return randomBytes.buffer;
  }
};

// src/webauthn-client.ts
var WebAuthnClient = class {
  constructor(options) {
    this.options = options;
  }
  options;
  async createCredential(username, displayName, serverOptions) {
    const challenge = ChallengeManager.generateChallenge();
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const createOptions = serverOptions || {
      challenge,
      rp: {
        name: this.options.rpName,
        id: this.options.rpId
      },
      user: {
        id: userId,
        name: username,
        displayName
      },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 }
        // ES256
      ],
      authenticatorSelection: {
        userVerification: "preferred",
        authenticatorAttachment: this.options.authenticatorAttachment
      },
      timeout: 6e4,
      attestation: "none"
    };
    return await navigator.credentials.create({
      publicKey: createOptions
    });
  }
  async getCredential(challenge, allowCredentials) {
    const getOptions = {
      challenge,
      rpId: this.options.rpId,
      userVerification: "preferred",
      timeout: 6e4,
      allowCredentials
    };
    return await navigator.credentials.get({
      publicKey: getOptions,
      mediation: this.options.conditionalMediation ? "conditional" : "optional"
    });
  }
};

// src/credential-store.ts
var CredentialStore = class {
  dbName = "MeshAuthDB";
  storeName = "credentials";
  async getDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async saveCredential(credential) {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || new Error("Credential transaction aborted"));
      const store = tx.objectStore(this.storeName);
      const request = store.put(credential);
      request.onerror = () => reject(request.error);
    });
  }
  async getCredentials() {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, "readonly");
      const store = tx.objectStore(this.storeName);
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async removeCredential(id) {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || new Error("Credential transaction aborted"));
      const store = tx.objectStore(this.storeName);
      const request = store.delete(id);
      request.onerror = () => reject(request.error);
    });
  }
};

// src/token-manager.ts
var TokenManager = class {
  static saveToken(token) {
    sessionStorage.setItem("meshauth_token", token);
  }
  static getToken() {
    return sessionStorage.getItem("meshauth_token");
  }
  static clearToken() {
    sessionStorage.removeItem("meshauth_token");
  }
  static getPayload(token) {
    try {
      const parts = token.split(".");
      if (parts.length !== 3) return null;
      const payload = parts[1];
      const decoded = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
      return JSON.parse(decoded);
    } catch (e) {
      return null;
    }
  }
  static isExpired(token) {
    const payload = this.getPayload(token);
    if (!payload || !payload.exp) return true;
    return payload.exp * 1e3 < Date.now();
  }
};

// src/encoding.ts
function bufferToBase64URL(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}
function base64URLToBuffer(base64URL) {
  const base64 = base64URL.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - base64.length % 4) % 4;
  const padded = base64 + "=".repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

// src/meshauth.ts
var MeshAuth = class {
  client;
  store;
  options;
  constructor(options) {
    LicenseValidator.validate(options);
    this.options = options || {};
    this.client = new WebAuthnClient(this.options);
    this.store = new CredentialStore();
  }
  async register(username, displayName) {
    let credential;
    if (this.options.serverUrl) {
      const beginRes = await fetch(`${this.options.serverUrl}/api/register/begin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, displayName })
      });
      if (!beginRes.ok) throw new Error(`Registration begin failed: ${beginRes.status} ${beginRes.statusText}`);
      const beginData = await beginRes.json();
      const serverOptions = beginData.publicKey;
      if (serverOptions && typeof serverOptions.challenge === "string") {
        serverOptions.challenge = base64URLToBuffer(serverOptions.challenge);
      }
      if (serverOptions && serverOptions.user && typeof serverOptions.user.id === "string") {
        serverOptions.user.id = base64URLToBuffer(serverOptions.user.id);
      }
      if (serverOptions && serverOptions.excludeCredentials) {
        serverOptions.excludeCredentials.forEach((c) => {
          if (typeof c.id === "string") c.id = base64URLToBuffer(c.id);
        });
      }
      credential = await this.client.createCredential(username, displayName, serverOptions);
      const completeRes = await fetch(`${this.options.serverUrl}/api/register/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: credential.id,
          rawId: bufferToBase64URL(credential.rawId),
          type: credential.type,
          response: {
            attestationObject: bufferToBase64URL(credential.response.attestationObject),
            clientDataJSON: bufferToBase64URL(credential.response.clientDataJSON)
          }
        })
      });
      if (!completeRes.ok) throw new Error(`Registration complete failed: ${completeRes.status} ${completeRes.statusText}`);
      const completeData = await completeRes.json();
      if (!completeData.success) throw new Error("Registration failed on server");
    } else {
      credential = await this.client.createCredential(username, displayName);
      await this.store.saveCredential({
        id: credential.id,
        username,
        createdAt: Date.now()
      });
    }
    return credential;
  }
  async authenticate(username) {
    try {
      if (this.options.serverUrl) {
        const beginRes = await fetch(`${this.options.serverUrl}/api/auth/begin`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username })
        });
        if (!beginRes.ok) throw new Error(`Auth begin failed: ${beginRes.status} ${beginRes.statusText}`);
        const beginData = await beginRes.json();
        const serverOptions = beginData.publicKey;
        if (serverOptions && typeof serverOptions.challenge === "string") {
          serverOptions.challenge = base64URLToBuffer(serverOptions.challenge);
        }
        if (serverOptions && serverOptions.allowCredentials) {
          serverOptions.allowCredentials.forEach((c) => {
            if (typeof c.id === "string") c.id = base64URLToBuffer(c.id);
          });
        }
        const challenge = serverOptions ? serverOptions.challenge : ChallengeManager.generateChallenge();
        const allowCredentials = serverOptions ? serverOptions.allowCredentials : void 0;
        const credential = await this.client.getCredential(challenge, allowCredentials);
        const completeRes = await fetch(`${this.options.serverUrl}/api/auth/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: credential.id,
            rawId: bufferToBase64URL(credential.rawId),
            type: credential.type,
            response: {
              authenticatorData: bufferToBase64URL(credential.response.authenticatorData),
              clientDataJSON: bufferToBase64URL(credential.response.clientDataJSON),
              signature: bufferToBase64URL(credential.response.signature),
              userHandle: credential.response.userHandle ? bufferToBase64URL(credential.response.userHandle) : null
            }
          })
        });
        if (!completeRes.ok) throw new Error(`Auth complete failed: ${completeRes.status} ${completeRes.statusText}`);
        const completeData = await completeRes.json();
        if (completeData.success && completeData.token) {
          TokenManager.saveToken(completeData.token);
          return { success: true, token: completeData.token };
        }
        return { success: false, error: completeData.error || "Server authentication failed" };
      } else {
        const challenge = ChallengeManager.generateChallenge();
        const credential = await this.client.getCredential(challenge);
        const stored = await this.store.getCredentials();
        const found = stored.find((c) => c.id === credential.id);
        if (!found) {
          return { success: false, error: "Credential not found locally" };
        }
        const key = await this.getOrCreateSigningKey();
        const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" })).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
        const payload = btoa(JSON.stringify({ sub: found.username, iat: Math.floor(Date.now() / 1e3), exp: Math.floor(Date.now() / 1e3) + 3600 })).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
        const signatureBuffer = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${header}.${payload}`));
        const signature = bufferToBase64URL(signatureBuffer);
        const token = `${header}.${payload}.${signature}`;
        TokenManager.saveToken(token);
        return { success: true, token };
      }
    } catch (e) {
      return { success: false, error: e.message };
    }
  }
  static isSupported() {
    return typeof window !== "undefined" && window.PublicKeyCredential !== void 0;
  }
  static async isConditionalMediationAvailable() {
    if (typeof window !== "undefined" && window.PublicKeyCredential && PublicKeyCredential.isConditionalMediationAvailable) {
      return await PublicKeyCredential.isConditionalMediationAvailable();
    }
    return false;
  }
  async getCredentials() {
    return this.store.getCredentials();
  }
  async removeCredential(credentialId) {
    return this.store.removeCredential(credentialId);
  }
  /**
   * Get or create a persistent HMAC signing key stored in IndexedDB.
   * This ensures JWT tokens signed locally can be verified across sessions.
   */
  async getOrCreateSigningKey() {
    const DB_NAME = "MeshAuthKeyDB";
    const STORE_NAME = "signing_keys";
    const KEY_ID = "primary_hmac";
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db2 = req.result;
        if (!db2.objectStoreNames.contains(STORE_NAME)) {
          db2.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const existing = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(KEY_ID);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (existing && existing.keyMaterial) {
      return crypto.subtle.importKey(
        "raw",
        existing.keyMaterial,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"]
      );
    }
    const keyMaterial = crypto.getRandomValues(new Uint8Array(32));
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put({ id: KEY_ID, keyMaterial: keyMaterial.buffer });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return crypto.subtle.importKey(
      "raw",
      keyMaterial,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"]
    );
  }
};

// src/events.ts
var EventEmitter = class {
  listeners = {};
  on(event, listener) {
    if (!this.listeners[event]) {
      this.listeners[event] = [];
    }
    this.listeners[event].push(listener);
  }
  emit(event, data) {
    const eventListeners = this.listeners[event];
    if (eventListeners) {
      eventListeners.forEach((listener) => listener(data));
    }
  }
};

// src/data-pipeline-tracer.ts
var PipelineStage = /* @__PURE__ */ ((PipelineStage2) => {
  PipelineStage2["RECEIPT"] = "RECEIPT";
  PipelineStage2["PARSING"] = "PARSING";
  PipelineStage2["MATCHING"] = "MATCHING";
  PipelineStage2["LOADING"] = "LOADING";
  return PipelineStage2;
})(PipelineStage || {});
var TriageSeverity = /* @__PURE__ */ ((TriageSeverity2) => {
  TriageSeverity2["CRITICAL"] = "CRITICAL";
  TriageSeverity2["HIGH"] = "HIGH";
  TriageSeverity2["MEDIUM"] = "MEDIUM";
  TriageSeverity2["LOW"] = "LOW";
  return TriageSeverity2;
})(TriageSeverity || {});
var ChannelDataPipelineTraceEngine = class {
  partners = /* @__PURE__ */ new Map();
  catalog = /* @__PURE__ */ new Map();
  loadedDatabase = /* @__PURE__ */ new Map();
  /**
   * Register a partner with authorization credentials and optional submission schedule window.
   */
  registerPartner(partnerId, secretToken, allowedScheduleWindows) {
    if (!partnerId || !partnerId.trim()) {
      throw new TypeError("ChannelDataPipelineTraceEngine: partnerId must be a non-empty string");
    }
    if (!secretToken || !secretToken.trim()) {
      throw new TypeError("ChannelDataPipelineTraceEngine: secretToken must be a non-empty string");
    }
    if (allowedScheduleWindows) {
      const { startHour, endHour } = allowedScheduleWindows;
      if (typeof startHour !== "number" || typeof endHour !== "number" || startHour < 0 || startHour > 24 || endHour < 0 || endHour > 24 || startHour > endHour) {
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
  registerCatalogEntity(entityKey, metadata) {
    if (!entityKey || !entityKey.trim()) {
      throw new TypeError("ChannelDataPipelineTraceEngine: entityKey must be a non-empty string");
    }
    this.catalog.set(entityKey, metadata || {});
  }
  /**
   * Trace an incoming data submission across receipt, parsing, matching, and database loading.
   */
  async processBatch(submission) {
    if (!submission || typeof submission !== "object") {
      throw new TypeError("ChannelDataPipelineTraceEngine: submission must be an object");
    }
    if (!submission.batchId || !submission.batchId.trim()) {
      throw new TypeError("ChannelDataPipelineTraceEngine: batchId must be a non-empty string");
    }
    if (!submission.partnerId || !submission.partnerId.trim()) {
      throw new TypeError("ChannelDataPipelineTraceEngine: partnerId must be a non-empty string");
    }
    if (!submission.fileName || !submission.fileName.trim()) {
      throw new TypeError("ChannelDataPipelineTraceEngine: fileName must be a non-empty string");
    }
    if (!["csv", "json"].includes(submission.format)) {
      throw new TypeError(`ChannelDataPipelineTraceEngine: Unsupported format '${submission.format}', must be 'csv' or 'json'`);
    }
    const stageBreakdown = {
      ["RECEIPT" /* RECEIPT */]: { processed: 0, errors: 0 },
      ["PARSING" /* PARSING */]: { processed: 0, errors: 0 },
      ["MATCHING" /* MATCHING */]: { processed: 0, errors: 0 },
      ["LOADING" /* LOADING */]: { processed: 0, errors: 0 }
    };
    const traces = [];
    stageBreakdown["RECEIPT" /* RECEIPT */].processed = 1;
    const partner = this.partners.get(submission.partnerId);
    if (!partner || partner.secretToken !== submission.authToken) {
      stageBreakdown["RECEIPT" /* RECEIPT */].errors = 1;
      return {
        batchId: submission.batchId,
        partnerId: submission.partnerId,
        fileName: submission.fileName,
        totalRecords: 0,
        successfulRecords: 0,
        failedRecords: 0,
        stageBreakdown,
        triageSeverity: "CRITICAL" /* CRITICAL */,
        customerExplanation: `Receipt failed: Authentication token invalid or unrecognized partner ID '${submission.partnerId}'. Please verify API credentials.`,
        traces
      };
    }
    if (partner.allowedScheduleWindows) {
      const submissionTime = new Date(submission.submittedAt || Date.now());
      const currentHour = submissionTime.getUTCHours();
      const { startHour, endHour } = partner.allowedScheduleWindows;
      if (currentHour < startHour || currentHour > endHour) {
        stageBreakdown["RECEIPT" /* RECEIPT */].errors = 1;
        return {
          batchId: submission.batchId,
          partnerId: submission.partnerId,
          fileName: submission.fileName,
          totalRecords: 0,
          successfulRecords: 0,
          failedRecords: 0,
          stageBreakdown,
          triageSeverity: "HIGH" /* HIGH */,
          customerExplanation: `Receipt failed: Submission received at ${currentHour}:00 UTC, which is outside the agreed delivery window (${startHour}:00 - ${endHour}:00 UTC).`,
          traces
        };
      }
    }
    if (submission.content === void 0 || submission.content === null || !submission.content.trim()) {
      stageBreakdown["RECEIPT" /* RECEIPT */].errors = 1;
      return {
        batchId: submission.batchId,
        partnerId: submission.partnerId,
        fileName: submission.fileName,
        totalRecords: 0,
        successfulRecords: 0,
        failedRecords: 0,
        stageBreakdown,
        triageSeverity: "HIGH" /* HIGH */,
        customerExplanation: `Receipt failed: Submitted file '${submission.fileName}' is empty or contains only whitespace.`,
        traces
      };
    }
    let rawItems = [];
    try {
      if (submission.format === "json") {
        const parsedJson = JSON.parse(submission.content);
        rawItems = Array.isArray(parsedJson) ? parsedJson : [parsedJson];
      } else {
        const lines = submission.content.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
        if (lines.length <= 1) {
          rawItems = [];
        } else {
          const headers = lines[0].split(",").map((h) => h.trim());
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(",").map((c) => c.trim());
            if (cols.length !== headers.length) {
              traces.push({
                recordIndex: i - 1,
                raw: lines[i],
                status: "FAILED",
                failedStage: "PARSING" /* PARSING */,
                failureReason: `Malformed CSV row: Expected ${headers.length} columns, found ${cols.length}`
              });
              stageBreakdown["PARSING" /* PARSING */].errors++;
              continue;
            }
            const item = {};
            headers.forEach((h, idx) => {
              item[h] = cols[idx];
            });
            rawItems.push(item);
          }
        }
      }
    } catch (parseErr) {
      stageBreakdown["PARSING" /* PARSING */].errors = 1;
      return {
        batchId: submission.batchId,
        partnerId: submission.partnerId,
        fileName: submission.fileName,
        totalRecords: 0,
        successfulRecords: 0,
        failedRecords: 0,
        stageBreakdown,
        triageSeverity: "CRITICAL" /* CRITICAL */,
        customerExplanation: `Parsing failed: Unable to parse file '${submission.fileName}' as ${submission.format.toUpperCase()} (${parseErr?.message || String(parseErr)}). Please review file formatting.`,
        traces
      };
    }
    const totalRecords = rawItems.length + traces.length;
    stageBreakdown["PARSING" /* PARSING */].processed += totalRecords;
    const successfullyLoaded = [];
    for (let idx = 0; idx < rawItems.length; idx++) {
      const item = rawItems[idx];
      const recordIdx = idx + traces.filter((t) => t.failedStage === "PARSING" /* PARSING */).length;
      const entityKey = item.entityId || item.id || item.sku || item.partnerCode || item.key;
      stageBreakdown["MATCHING" /* MATCHING */].processed++;
      if (!entityKey) {
        stageBreakdown["MATCHING" /* MATCHING */].errors++;
        traces.push({
          recordIndex: recordIdx,
          raw: item,
          parsed: item,
          status: "FAILED",
          failedStage: "MATCHING" /* MATCHING */,
          failureReason: "Missing identifier attribute ('entityId', 'id', 'sku', or 'partnerCode') for catalog matching"
        });
        continue;
      }
      const matchedMetadata = this.catalog.get(entityKey);
      if (!matchedMetadata) {
        stageBreakdown["MATCHING" /* MATCHING */].errors++;
        traces.push({
          recordIndex: recordIdx,
          entityKey,
          raw: item,
          parsed: item,
          status: "FAILED",
          failedStage: "MATCHING" /* MATCHING */,
          failureReason: `Unmatched entity: Identifier '${entityKey}' does not exist in master catalog reference`
        });
        continue;
      }
      stageBreakdown["LOADING" /* LOADING */].processed++;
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
        status: "SUCCESS"
      });
    }
    if (successfullyLoaded.length > 0) {
      const currentList = this.loadedDatabase.get(submission.partnerId) || [];
      this.loadedDatabase.set(submission.partnerId, currentList.concat(successfullyLoaded));
    }
    const successfulRecords = successfullyLoaded.length;
    const failedRecords = traces.filter((t) => t.status === "FAILED").length;
    let triageSeverity = "LOW" /* LOW */;
    let customerExplanation = `Batch '${submission.batchId}' processed successfully: ${successfulRecords} of ${totalRecords} records loaded into database.`;
    if (failedRecords > 0) {
      if (successfulRecords === 0 && totalRecords > 0) {
        triageSeverity = "CRITICAL" /* CRITICAL */;
        const topReason = traces.find((t) => t.status === "FAILED")?.failureReason;
        customerExplanation = `Complete batch failure on '${submission.fileName}': 0 of ${totalRecords} records loaded. Root cause: ${topReason}.`;
      } else {
        const failRate = failedRecords / totalRecords;
        triageSeverity = failRate > 0.3 ? "HIGH" /* HIGH */ : "MEDIUM" /* MEDIUM */;
        const parsingErrors = stageBreakdown["PARSING" /* PARSING */].errors;
        const matchingErrors = stageBreakdown["MATCHING" /* MATCHING */].errors;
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
  triageIssue(report) {
    if (!report || typeof report !== "object") {
      throw new TypeError("ChannelDataPipelineTraceEngine: report must be an object");
    }
    if (report.failedRecords === 0) {
      return {
        action: "CLOSE_TICKET_AUTO",
        priority: "P4",
        customerNotice: `File '${report.fileName}' was loaded without errors (${report.successfulRecords} records processed).`
      };
    }
    if (report.stageBreakdown["RECEIPT" /* RECEIPT */].errors > 0) {
      return {
        action: "REQUEST_CREDENTIAL_VERIFICATION",
        priority: "P1",
        customerNotice: report.customerExplanation
      };
    }
    if (report.stageBreakdown["PARSING" /* PARSING */].errors > 0) {
      return {
        action: "REQUEST_SCHEMA_CORRECTION",
        priority: "P2",
        customerNotice: `File structure issue in '${report.fileName}': Several rows deviate from expected column formats. Please export using comma delimiter with matching column headers.`
      };
    }
    return {
      action: "INITIATE_CATALOG_SYNC",
      priority: report.triageSeverity === "CRITICAL" /* CRITICAL */ ? "P1" : "P3",
      customerNotice: report.customerExplanation
    };
  }
};

// src/data-quality-gate.ts
var DataQualityGateError = class extends Error {
  report;
  constructor(message, report) {
    super(message);
    this.name = "DataQualityGateError";
    this.report = report;
  }
};
function assertValidContract(contract) {
  if (!contract || typeof contract !== "object" || Array.isArray(contract)) {
    throw new TypeError("DataQualityGate: contract must be an object");
  }
  if (typeof contract.contractId !== "string" || !contract.contractId.trim()) {
    throw new TypeError("DataQualityGate: contractId must be a non-empty string");
  }
  if (!Array.isArray(contract.requiredColumns) || contract.requiredColumns.length === 0) {
    throw new TypeError("DataQualityGate: requiredColumns must be a non-empty array");
  }
  if (contract.maxErrorRate !== void 0) {
    if (typeof contract.maxErrorRate !== "number" || !Number.isFinite(contract.maxErrorRate) || contract.maxErrorRate < 0 || contract.maxErrorRate > 1) {
      throw new RangeError("DataQualityGate: maxErrorRate must be a finite number between 0 and 1");
    }
  }
  if (contract.maxSkewMs !== void 0 && (typeof contract.maxSkewMs !== "number" || !Number.isFinite(contract.maxSkewMs) || contract.maxSkewMs < 0)) {
    throw new RangeError("DataQualityGate: maxSkewMs must be a non-negative finite number");
  }
}
function validateRecord(rec, index, contract, seenKeys, nowMs) {
  if (!rec || typeof rec !== "object" || Array.isArray(rec)) {
    return [{ index, field: "$", code: "INVALID_RECORD", message: "Record must be a plain object" }];
  }
  const obj = rec;
  const out = [];
  for (const col of contract.requiredColumns) {
    const val = obj[col];
    if (val === void 0 || val === null || typeof val === "string" && !val.trim()) {
      out.push({ index, field: col, code: "MISSING_COLUMN", message: `Required column '${col}' is missing or empty` });
    }
  }
  for (const [field, bound] of Object.entries(contract.numericBounds || {})) {
    if (obj[field] === void 0 || obj[field] === null) continue;
    const raw = obj[field];
    const num = typeof raw === "number" ? raw : Number.NaN;
    if (!Number.isFinite(num)) {
      out.push({ index, field, code: "INVALID_NUMBER", message: `Field '${field}' must be a finite number` });
      continue;
    }
    if (bound.integerOnly && !Number.isInteger(num)) {
      out.push({ index, field, code: "RANGE_VIOLATION", message: `Field '${field}' must be an integer` });
    }
    if (bound.min !== void 0 && num < bound.min) {
      out.push({ index, field, code: "RANGE_VIOLATION", message: `Field '${field}' (${num}) is below min ${bound.min}` });
    }
    if (bound.max !== void 0 && num > bound.max) {
      out.push({ index, field, code: "RANGE_VIOLATION", message: `Field '${field}' (${num}) exceeds max ${bound.max}` });
    }
  }
  for (const [field, allowed] of Object.entries(contract.allowedValues || {})) {
    const raw = obj[field];
    if (raw === void 0 || raw === null) continue;
    if (!allowed.includes(String(raw))) {
      out.push({ index, field, code: "ENUM_VIOLATION", message: `Field '${field}' value '${String(raw)}' is not allowed` });
    }
  }
  if (contract.uniqueKey) {
    const keyVal = obj[contract.uniqueKey];
    if (keyVal !== void 0 && keyVal !== null) {
      const k = String(keyVal);
      if (seenKeys.has(k)) {
        out.push({ index, field: contract.uniqueKey, code: "DUPLICATE_KEY", message: `Duplicate key '${k}' for '${contract.uniqueKey}'` });
      } else {
        seenKeys.add(k);
      }
    }
  }
  if (contract.freshnessField && contract.maxSkewMs !== void 0) {
    const tsRaw = obj[contract.freshnessField];
    const tsMs = typeof tsRaw === "number" ? tsRaw : typeof tsRaw === "string" ? Date.parse(tsRaw) : Number.NaN;
    if (!Number.isFinite(tsMs) || Math.abs(nowMs - tsMs) > contract.maxSkewMs) {
      out.push({ index, field: contract.freshnessField, code: "STALE_TIMESTAMP", message: `Timestamp on '${contract.freshnessField}' exceeds allowed skew` });
    }
  }
  return out;
}
function evaluateBatchQuality(records, contract) {
  assertValidContract(contract);
  if (!Array.isArray(records) || records.length === 0) {
    throw new TypeError("DataQualityGate: records must be a non-empty array");
  }
  const validRecords = [];
  const quarantinedRecords = [];
  const violations = [];
  const seenKeys = /* @__PURE__ */ new Set();
  const nowMs = contract.referenceTimeMs ?? Date.now();
  for (let i = 0; i < records.length; i += 1) {
    const rowViolations = validateRecord(records[i], i, contract, seenKeys, nowMs);
    if (rowViolations.length === 0) {
      validRecords.push(records[i]);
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
    violations
  };
}
async function publishIfHealthy(records, contract, downstreamSink) {
  if (typeof downstreamSink !== "function") {
    throw new TypeError("DataQualityGate: downstreamSink must be a function");
  }
  const report = evaluateBatchQuality(records, contract);
  if (!report.passed) {
    throw new DataQualityGateError(
      `Quality contract '${report.contractId}' failed: errorRate=${report.errorRate.toFixed(4)} (${report.quarantinedRecords.length}/${report.totalRecords} quarantined)`,
      report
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

// src/verify-repair.ts
var VerifyRepairError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.name = "VerifyRepairError";
    this.code = code;
  }
};
var MAX_SESSION_TTL_MS = 864e5;
var DEFAULT_RUBRIC = {
  version: "1.0.0",
  passThreshold: 80,
  checks: [
    { id: "rp_id_format", weight: 20, threshold: 1, kind: "mechanical", description: "rpId lowercase domain matching ^[a-z0-9.-]+$" },
    { id: "origin_https_norm", weight: 15, threshold: 1, kind: "mechanical", description: "origin trimmed lowercase https:// URL without trailing slash" },
    { id: "timestamp_bounds", weight: 25, threshold: 1, kind: "mechanical", description: "createdAt > 0 finite integer, expiresAt >= createdAt, TTL <= 86400000 ms" },
    { id: "metadata_defaults", weight: 15, threshold: 1, kind: "mechanical", description: "scopes array present, metadata plain object, username trimmed" },
    { id: "credential_integrity", weight: 25, threshold: 1, kind: "non_mechanical", description: "non-empty credentialId, non-empty username, valid 3-part token if success" }
  ]
};
var RP_RE = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;
var ORIGIN_RE = /^https:\/\/[a-z0-9.-]+(?::\d+)?$/;
var TOKEN_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
function validateRubric(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new VerifyRepairError("INVALID_RUBRIC", "Rubric must be a JSON object");
  }
  const obj = raw;
  const checks = obj.checks;
  const passThreshold = obj.passThreshold;
  if (!Array.isArray(checks) || checks.length === 0) {
    throw new VerifyRepairError("INVALID_RUBRIC", "Rubric must define non-empty checks array");
  }
  if (typeof passThreshold !== "number" || passThreshold < 0 || passThreshold > 100) {
    throw new VerifyRepairError("INVALID_RUBRIC", "passThreshold must be between 0 and 100");
  }
  let sum = 0;
  for (const c of checks) {
    if (!c || typeof c !== "object" || typeof c.weight !== "number" || c.weight <= 0) {
      throw new VerifyRepairError("INVALID_RUBRIC", "Each rubric check requires positive weight");
    }
    sum += c.weight;
  }
  if (sum !== 100) {
    throw new VerifyRepairError("INVALID_RUBRIC", `Rubric check weights must sum to 100 (got ${sum})`);
  }
  return obj;
}
async function loadRubric(rubricPath) {
  if (!rubricPath) return DEFAULT_RUBRIC;
  const fsMod = "node:fs/promises";
  let text;
  try {
    const fs = await import(fsMod);
    text = await fs.readFile(rubricPath, "utf-8");
  } catch (err) {
    throw new VerifyRepairError("RUBRIC_LOAD_ERROR", `Failed reading rubric at ${rubricPath}: ${err instanceof Error ? err.message : String(err)}`);
  }
  try {
    return validateRubric(JSON.parse(text));
  } catch (err) {
    if (err instanceof VerifyRepairError) throw err;
    throw new VerifyRepairError("INVALID_RUBRIC", `Malformed rubric JSON at ${rubricPath}`);
  }
}
function assertArtifactObject(artifact) {
  if (!artifact || typeof artifact !== "object" || Array.isArray(artifact)) {
    throw new VerifyRepairError("INVALID_ARTIFACT", "Auth output artifact must be a plain object");
  }
  return artifact;
}
function verifyAuthArtifact(artifact, rubric = DEFAULT_RUBRIC) {
  assertArtifactObject(artifact);
  const cfg = validateRubric(rubric);
  const checks = [];
  const nonMechanicalFaults = [];
  const humanReport = [];
  let score = 0;
  for (const check of cfg.checks) {
    let passed = false;
    let reason;
    if (check.id === "rp_id_format") {
      passed = typeof artifact.rpId === "string" && RP_RE.test(artifact.rpId) && artifact.rpId === artifact.rpId.trim().toLowerCase();
      if (!passed) reason = `Invalid rpId format: ${String(artifact.rpId)}`;
    } else if (check.id === "origin_https_norm") {
      passed = typeof artifact.origin === "string" && ORIGIN_RE.test(artifact.origin);
      if (!passed) reason = `Origin must be trimmed lowercase https:// URL without trailing slash: ${String(artifact.origin)}`;
    } else if (check.id === "timestamp_bounds") {
      const cOk = typeof artifact.createdAt === "number" && Number.isFinite(artifact.createdAt) && artifact.createdAt > 0;
      const eOk = typeof artifact.expiresAt === "number" && Number.isFinite(artifact.expiresAt) && artifact.expiresAt >= artifact.createdAt;
      const ttlOk = cOk && eOk && artifact.expiresAt - artifact.createdAt <= MAX_SESSION_TTL_MS;
      passed = ttlOk;
      if (!passed) reason = `Invalid timestamp bounds (createdAt=${String(artifact.createdAt)}, expiresAt=${String(artifact.expiresAt)})`;
    } else if (check.id === "metadata_defaults") {
      const userTrim = typeof artifact.username === "string" && artifact.username === artifact.username.trim();
      const scopesOk = Array.isArray(artifact.scopes);
      const metaOk = Boolean(artifact.metadata) && typeof artifact.metadata === "object" && !Array.isArray(artifact.metadata);
      passed = userTrim && scopesOk && metaOk;
      if (!passed) reason = "Username whitespace or missing scopes/metadata container";
    } else if (check.id === "credential_integrity") {
      const credOk = typeof artifact.credentialId === "string" && artifact.credentialId.trim().length > 0;
      const userOk = typeof artifact.username === "string" && artifact.username.trim().length > 0;
      const tokOk = artifact.success !== true || typeof artifact.token === "string" && TOKEN_RE.test(artifact.token);
      passed = credOk && userOk && tokOk;
      if (!passed) {
        const faults = [];
        if (!credOk) faults.push("credentialId is missing or empty (cannot be invented)");
        if (!userOk) faults.push("username is missing or empty (cannot be invented)");
        if (!tokOk) faults.push("token is missing or invalid 3-part base64url JWT (cannot fabricate signature)");
        reason = faults.join("; ");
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
    humanReport
  };
}
function repairAuthArtifact(artifact) {
  assertArtifactObject(artifact);
  const next = { ...artifact };
  const repairedFields = [];
  if (typeof next.rpId === "string") {
    const cleanRp = next.rpId.trim().toLowerCase();
    if (cleanRp !== next.rpId) {
      next.rpId = cleanRp;
      repairedFields.push("rpId");
    }
  }
  if (typeof next.origin === "string") {
    const cleanOrigin = next.origin.trim().toLowerCase().replace(/\/+$/, "");
    if (cleanOrigin !== next.origin) {
      next.origin = cleanOrigin;
      repairedFields.push("origin");
    }
  }
  if (typeof next.username === "string" && next.username.trim() !== next.username) {
    next.username = next.username.trim();
    repairedFields.push("username");
  }
  const nowMs = Date.now();
  let created = typeof next.createdAt === "number" && Number.isFinite(next.createdAt) && next.createdAt > 0 ? Math.trunc(next.createdAt) : nowMs;
  let expires = typeof next.expiresAt === "number" && Number.isFinite(next.expiresAt) && next.expiresAt > 0 ? Math.trunc(next.expiresAt) : created + 36e5;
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
    repairedFields.push("createdAt");
  }
  if (expires !== next.expiresAt) {
    next.expiresAt = expires;
    repairedFields.push("expiresAt");
  }
  if (!Array.isArray(next.scopes)) {
    next.scopes = [];
    repairedFields.push("scopes");
  }
  if (!next.metadata || typeof next.metadata !== "object" || Array.isArray(next.metadata)) {
    next.metadata = {};
    repairedFields.push("metadata");
  }
  return { artifact: next, repairedFields };
}
async function verifyAndRepairAuthLoop(artifact, options = {}) {
  assertArtifactObject(artifact);
  const rubric = options.rubric ?? await loadRubric(options.rubricPath);
  const maxRounds = Math.min(Math.max(1, Math.trunc(options.maxRounds ?? 3)), 3);
  let current = { ...artifact };
  let verification = verifyAuthArtifact(current, rubric);
  const initialScore = verification.score;
  const ledger = [];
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
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (repairedFields.length === 0) break;
  }
  if (options.ledgerPath && ledger.length > 0) {
    const fsMod = "node:fs/promises";
    const pathMod = "node:path";
    const fs = await import(fsMod);
    const path = await import(pathMod);
    await fs.mkdir(path.dirname(options.ledgerPath), { recursive: true });
    await fs.appendFile(options.ledgerPath, ledger.map((e) => JSON.stringify(e)).join("\n") + "\n", "utf-8");
  }
  return {
    initialScore,
    finalScore: verification.score,
    passed: verification.passed,
    roundsExecuted,
    artifact: current,
    finalVerification: verification,
    ledger
  };
}

// src/pipeline-verify-repair.ts
var DEFAULT_PIPELINE_RUBRIC = {
  version: "1.0.0",
  passThreshold: 80,
  maxRounds: 3,
  checks: [
    {
      id: "batch_ids_trimmed",
      weight: 15,
      threshold: 1,
      kind: "mechanical",
      description: "batchId, partnerId, and fileName have no leading or trailing whitespace"
    },
    {
      id: "record_counts_consistent",
      weight: 20,
      threshold: 1,
      kind: "mechanical",
      description: "totalRecords, successfulRecords, and failedRecords are non-negative integers matching traces"
    },
    {
      id: "severity_normalized",
      weight: 20,
      threshold: 1,
      kind: "mechanical",
      description: "triageSeverity is canonical uppercase CRITICAL, HIGH, MEDIUM, or LOW"
    },
    {
      id: "traces_array_present",
      weight: 20,
      threshold: 1,
      kind: "mechanical",
      description: "traces array and all 4 PipelineStage stageBreakdown entries are present"
    },
    {
      id: "identity_and_explanation_present",
      weight: 25,
      threshold: 1,
      kind: "non_mechanical",
      description: "batchId, partnerId, and customerExplanation are non-empty human-verifiable strings"
    }
  ]
};
var VALID_SEVERITIES = /* @__PURE__ */ new Set(["CRITICAL", "HIGH", "MEDIUM", "LOW"]);
var PIPELINE_STAGES = ["RECEIPT", "PARSING", "MATCHING", "LOADING"];
function validateRubric2(rubric) {
  if (!rubric || !Array.isArray(rubric.checks)) {
    throw new Error("Invalid pipeline rubric: checks array required");
  }
  const total = rubric.checks.reduce((acc, c) => acc + c.weight, 0);
  if (total !== 100) {
    throw new Error(`Invalid pipeline rubric: weights must sum to 100 (got ${total})`);
  }
}
async function loadPipelineRubric(rubricPath) {
  if (!rubricPath) return DEFAULT_PIPELINE_RUBRIC;
  const fsMod = "node:fs/promises";
  const fs = await import(
    /* @vite-ignore */
    fsMod
  );
  const raw = await fs.readFile(rubricPath, "utf-8");
  const parsed = JSON.parse(raw);
  validateRubric2(parsed);
  return parsed;
}
function evalCheck(id, report) {
  if (id === "batch_ids_trimmed") {
    for (const k of ["batchId", "partnerId", "fileName"]) {
      const v = report[k];
      if (typeof v !== "string" || v !== v.trim()) {
        return [false, `${k} contains untrimmed whitespace or is missing`];
      }
    }
    return [true, "identifiers trimmed"];
  }
  if (id === "record_counts_consistent") {
    const total = report.totalRecords;
    const ok = report.successfulRecords;
    const fail = report.failedRecords;
    if (!Number.isInteger(total) || !Number.isInteger(ok) || !Number.isInteger(fail)) {
      return [false, "counts must be integers"];
    }
    if (total < 0 || ok < 0 || fail < 0) {
      return [false, "counts must be non-negative"];
    }
    if (total !== ok + fail) {
      return [false, "totalRecords does not equal successfulRecords + failedRecords"];
    }
    if (Array.isArray(report.traces) && report.traces.length !== total) {
      return [false, "totalRecords does not match traces.length"];
    }
    return [true, "record counts consistent"];
  }
  if (id === "severity_normalized") {
    const sev = report.triageSeverity;
    if (typeof sev === "string" && VALID_SEVERITIES.has(sev)) {
      return [true, "triageSeverity canonical"];
    }
    return [false, `triageSeverity '${String(sev)}' must be uppercase CRITICAL/HIGH/MEDIUM/LOW`];
  }
  if (id === "traces_array_present") {
    if (!Array.isArray(report.traces)) {
      return [false, "traces array missing"];
    }
    const sb = report.stageBreakdown;
    if (!sb || typeof sb !== "object" || Array.isArray(sb)) {
      return [false, "stageBreakdown object missing"];
    }
    for (const st of PIPELINE_STAGES) {
      if (!sb[st] || typeof sb[st] !== "object") {
        return [false, `stageBreakdown.${st} missing`];
      }
    }
    return [true, "traces and stageBreakdown complete"];
  }
  if (id === "identity_and_explanation_present") {
    const b = typeof report.batchId === "string" ? report.batchId.trim() : "";
    const p = typeof report.partnerId === "string" ? report.partnerId.trim() : "";
    const exp = typeof report.customerExplanation === "string" ? report.customerExplanation.trim() : "";
    if (!b || !p || !exp) {
      return [false, "batchId, partnerId, and customerExplanation require human input"];
    }
    return [true, "identity and explanation present"];
  }
  return [false, `unknown rubric check: ${id}`];
}
function verifyPipelineTraceReport(report, rubric = DEFAULT_PIPELINE_RUBRIC) {
  if (!report || typeof report !== "object" || Array.isArray(report)) {
    throw new Error("PipelineTraceReport payload must be a JSON object");
  }
  validateRubric2(rubric);
  const obj = report;
  const checks = [];
  const nonMechanicalFaults = [];
  const humanReport = [];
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
      reason: passed ? void 0 : reason
    });
    if (!passed && check.kind === "non_mechanical") {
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
    humanReport
  };
}
function repairPipelineTraceReport(report) {
  if (!report || typeof report !== "object" || Array.isArray(report)) {
    throw new Error("PipelineTraceReport payload must be a JSON object");
  }
  const copy = JSON.parse(JSON.stringify(report));
  const repairedFields = [];
  for (const k of ["batchId", "partnerId", "fileName"]) {
    if (typeof copy[k] === "string") {
      const trimmed = copy[k].trim();
      if (trimmed !== copy[k]) {
        copy[k] = trimmed;
        repairedFields.push(k);
      }
    }
  }
  if (typeof copy.triageSeverity === "string") {
    const norm = copy.triageSeverity.trim().toUpperCase();
    if (VALID_SEVERITIES.has(norm) && norm !== copy.triageSeverity) {
      copy.triageSeverity = norm;
      repairedFields.push("triageSeverity");
    }
  }
  if (!Array.isArray(copy.traces)) {
    copy.traces = [];
    repairedFields.push("traces");
  }
  if (!copy.stageBreakdown || typeof copy.stageBreakdown !== "object" || Array.isArray(copy.stageBreakdown)) {
    copy.stageBreakdown = {};
    repairedFields.push("stageBreakdown");
  }
  const sb = copy.stageBreakdown;
  for (const st of PIPELINE_STAGES) {
    if (!sb[st] || typeof sb[st] !== "object") {
      sb[st] = { processed: 0, errors: 0 };
      if (!repairedFields.includes("stageBreakdown")) {
        repairedFields.push("stageBreakdown");
      }
    }
  }
  const traces = copy.traces;
  const sucRaw = Number.isInteger(copy.successfulRecords) && copy.successfulRecords >= 0 ? copy.successfulRecords : traces.filter((t) => t && t.status === "SUCCESS").length;
  const failRaw = Number.isInteger(copy.failedRecords) && copy.failedRecords >= 0 ? copy.failedRecords : Math.max(0, traces.length - sucRaw);
  const totalFixed = traces.length > 0 ? traces.length : sucRaw + failRaw;
  if (copy.successfulRecords !== sucRaw) {
    copy.successfulRecords = sucRaw;
    repairedFields.push("successfulRecords");
  }
  if (copy.failedRecords !== failRaw) {
    copy.failedRecords = failRaw;
    repairedFields.push("failedRecords");
  }
  if (copy.totalRecords !== totalFixed) {
    copy.totalRecords = totalFixed;
    repairedFields.push("totalRecords");
  }
  return { artifact: copy, repairedFields };
}
async function verifyAndRepairPipelineLoop(report, options = {}) {
  const rubric = options.rubric ?? await loadPipelineRubric(options.rubricPath);
  validateRubric2(rubric);
  const maxRounds = Math.min(3, Math.max(1, options.maxRounds ?? rubric.maxRounds ?? 3));
  let current = JSON.parse(JSON.stringify(report));
  let evalRes = verifyPipelineTraceReport(current, rubric);
  const initialScore = evalRes.score;
  const ledger = [];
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
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  if (options.ledgerPath && ledger.length > 0) {
    const fsMod = "node:fs/promises";
    const pathMod = "node:path";
    const fs = await import(
      /* @vite-ignore */
      fsMod
    );
    const path = await import(
      /* @vite-ignore */
      pathMod
    );
    await fs.mkdir(path.dirname(options.ledgerPath), { recursive: true });
    await fs.appendFile(options.ledgerPath, ledger.map((l) => JSON.stringify(l)).join("\n") + "\n", "utf-8");
  }
  return {
    initialScore,
    finalScore: evalRes.score,
    passed: evalRes.passed,
    roundsExecuted,
    finalArtifact: current,
    nonMechanicalFaults: evalRes.nonMechanicalFaults,
    humanReport: evalRes.humanReport,
    ledger
  };
}

// src/sdk-event-attribution.ts
var SdkEventAttributionError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "SdkEventAttributionError";
  }
};
var DEFAULT_CHANNELS = ["web", "ios", "android", "api"];
function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}
function ingestCustomerEvents(events, config) {
  if (!Array.isArray(events) || events.length === 0) {
    throw new SdkEventAttributionError("events must be a non-empty array");
  }
  if (!config || typeof config.nowMs !== "number" || !Number.isFinite(config.nowMs) || config.nowMs <= 0) {
    throw new SdkEventAttributionError("config.nowMs must be a positive epoch millisecond timestamp");
  }
  const maxSkewMs = config.maxClockSkewMs ?? 3e5;
  if (typeof maxSkewMs !== "number" || !Number.isFinite(maxSkewMs) || maxSkewMs < 0) {
    throw new SdkEventAttributionError("config.maxClockSkewMs must be a non-negative number");
  }
  const allowed = new Set(config.allowedChannels ?? DEFAULT_CHANNELS);
  const seen = new Set(config.seenEventIds ?? []);
  const accepted = [];
  const rejected = [];
  let duplicateCount = 0;
  let acceptedRevenueCents = 0;
  events.forEach((raw, index) => {
    if (!raw || typeof raw !== "object") {
      rejected.push({ index, eventId: "", reason: "invalid_event_object" });
      return;
    }
    const eventId = nonEmptyString(raw.eventId);
    if (!eventId) {
      rejected.push({ index, eventId: "", reason: "missing_event_id" });
      return;
    }
    if (seen.has(eventId)) {
      duplicateCount += 1;
      return;
    }
    const eventType = nonEmptyString(raw.eventType);
    if (!eventType) {
      rejected.push({ index, eventId, reason: "missing_event_type" });
      return;
    }
    const userId = nonEmptyString(raw.userId) ?? void 0;
    const anonymousId = nonEmptyString(raw.anonymousId) ?? void 0;
    const identityKey = userId ?? anonymousId;
    if (!identityKey) {
      rejected.push({ index, eventId, reason: "missing_identity" });
      return;
    }
    const channel = nonEmptyString(raw.channel);
    if (!channel || !allowed.has(channel)) {
      rejected.push({ index, eventId, reason: "disallowed_channel" });
      return;
    }
    if (typeof raw.timestampMs !== "number" || !Number.isFinite(raw.timestampMs) || raw.timestampMs <= 0) {
      rejected.push({ index, eventId, reason: "invalid_timestamp" });
      return;
    }
    if (raw.timestampMs > config.nowMs + maxSkewMs) {
      rejected.push({ index, eventId, reason: "timestamp_in_future" });
      return;
    }
    const cents = raw.amountCents ?? 0;
    if (typeof cents !== "number" || !Number.isInteger(cents) || cents < 0) {
      rejected.push({ index, eventId, reason: "invalid_amount_cents" });
      return;
    }
    seen.add(eventId);
    acceptedRevenueCents += cents;
    accepted.push({ eventId, eventType, identityKey, anonymousId, userId, channel, timestampMs: raw.timestampMs, amountCents: cents });
  });
  if (config.seenEventIds) {
    for (const id of seen) config.seenEventIds.add(id);
  }
  return { totalReceived: events.length, accepted, duplicateCount, rejected, acceptedRevenueCents };
}
async function flushAttributedBatch(events, config, sinkFn) {
  if (typeof sinkFn !== "function") {
    throw new SdkEventAttributionError("sinkFn must be a callable function");
  }
  const report = ingestCustomerEvents(events, config);
  if (report.accepted.length === 0) {
    return { report, sinkResult: null };
  }
  try {
    const sinkResult = await sinkFn(report.accepted);
    return { report, sinkResult };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new SdkEventAttributionError(`Telemetry sink delivery failed: ${detail}`);
  }
}
function runSdkAttributionBenchmark() {
  const nowMs = 176e10;
  const cfg = { nowMs, maxClockSkewMs: 3e5 };
  const cases = [
    { batch: [{ eventId: "b1", eventType: "signup", userId: "u1", channel: "web", timestampMs: nowMs, amountCents: 0 }], expectedAccept: 1 },
    { batch: [{ eventId: "b2", eventType: "purchase", anonymousId: "a2", channel: "ios", timestampMs: nowMs - 1e3, amountCents: 2500 }], expectedAccept: 1 },
    { batch: [{ eventId: "b3", eventType: "open", userId: "u3", channel: "android", timestampMs: nowMs + 3e5 }], expectedAccept: 1 },
    { batch: [{ eventId: "", eventType: "click", userId: "u4", channel: "web", timestampMs: nowMs }], expectedAccept: 0 },
    { batch: [{ eventId: "b5", eventType: "click", channel: "web", timestampMs: nowMs }], expectedAccept: 0 },
    { batch: [{ eventId: "b6", eventType: "purchase", userId: "u6", channel: "web", timestampMs: nowMs, amountCents: 12.5 }], expectedAccept: 0 },
    { batch: [{ eventId: "b7", eventType: "purchase", userId: "u7", channel: "web", timestampMs: nowMs, amountCents: -100 }], expectedAccept: 0 },
    { batch: [{ eventId: "b8", eventType: "view", userId: "u8", channel: "unknown", timestampMs: nowMs }], expectedAccept: 0 },
    { batch: [{ eventId: "b9", eventType: "ping", userId: "u9", channel: "api", timestampMs: nowMs + 300001 }], expectedAccept: 0 },
    {
      batch: [
        { eventId: "b10", eventType: "purchase", userId: "u10", channel: "web", timestampMs: nowMs, amountCents: 500 },
        { eventId: "b10", eventType: "purchase", userId: "u10", channel: "web", timestampMs: nowMs, amountCents: 500 }
      ],
      expectedAccept: 1
    }
  ];
  const baselineMatched = cases.filter((c) => c.batch.length === c.expectedAccept).length;
  const gatedMatched = cases.filter((c) => ingestCustomerEvents(c.batch, cfg).accepted.length === c.expectedAccept).length;
  const totalCases = cases.length;
  return {
    totalCases,
    baselineMatched,
    gatedMatched,
    baselineAccuracy: Number((baselineMatched / totalCases).toFixed(4)),
    gatedAccuracy: Number((gatedMatched / totalCases).toFixed(4))
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ChannelDataPipelineTraceEngine,
  DEFAULT_RUBRIC,
  DataQualityGateError,
  EventEmitter,
  MAX_SESSION_TTL_MS,
  MeshAuth,
  PipelineStage,
  SdkEventAttributionError,
  TriageSeverity,
  VerifyRepairError,
  evaluateBatchQuality,
  flushAttributedBatch,
  ingestCustomerEvents,
  loadPipelineRubric,
  loadRubric,
  publishIfHealthy,
  repairAuthArtifact,
  repairPipelineTraceReport,
  runSdkAttributionBenchmark,
  validateRubric,
  verifyAndRepairAuthLoop,
  verifyAndRepairPipelineLoop,
  verifyAuthArtifact,
  verifyPipelineTraceReport
});
//# sourceMappingURL=index.js.map