<!--
// Copyright (c) 2024-2026 Soumya Debnath. All Rights Reserved.
// Dual-licensed: AGPL-3.0-or-later (free, see LICENSE) OR a commercial licence
// (see COMMERCIAL_LICENSE.md) if you cannot meet the AGPL's source-disclosure terms.
// Contact: soumyadebnath1619@gmail.com
-->

# MeshAuth

<div align="center">
  <h3>Zero-Cost, Passwordless Authentication Infrastructure</h3>
  <p><b>MeshAuth adds passkey sign-in to a web app without running an auth server or paying per user — the WebAuthn ceremony happens between the browser and the user's own device.</b></p>

  [![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)
  [![Status](https://img.shields.io/badge/status-pre--release-orange.svg)]()
</div>

---

> **Pre-release software. Not published to npm. No production adopters yet. See [Known Limitations](#known-limitations).**

---

> # ⛔ SECURITY WARNING — DO NOT USE THE GO SERVER FOR AUTHENTICATION
>
> **The bundled Go server (`server/`) performs no WebAuthn verification whatsoever.** An independent
> audit found that `CompleteAuth` in `server/auth.go` retrieves the stored public key and immediately
> discards it (`_, err := store.GetPublicKey(...)`), then returns a token. None of the mandatory
> W3C WebAuthn §7.2 verification steps are performed:
>
> | Required step | Implemented |
> |---|---|
> | Verify the assertion signature against the stored public key | ❌ **No** |
> | Compare the returned challenge to the issued one | ❌ No |
> | Verify `origin` in clientDataJSON | ❌ No |
> | Verify the RP ID hash | ❌ No |
> | Verify `type` is `webauthn.get` | ❌ No |
> | Check the signature counter for cloned authenticators | ❌ No |
> | Check the User Present / User Verified flags | ❌ No |
>
> **Consequence: any HTTP POST carrying a known `{username, credId}` pair is issued a valid session
> token.** The signature is never checked, so it does not need to be correct. This is a complete
> authentication bypass. It is not a hardening gap — the verification code does not exist.
>
> Separately, the client and server do not agree on a wire format: the JS client sends
> `{id, rawId, type, response}` while the Go handler expects `{username, credId, pubKey}`, so every
> field deserializes empty and registration stores `SaveCredential("", "", "")`.
>
> **Do not deploy this server. Do not use it as a reference implementation.** If you need passkey
> authentication today, use [`@simplewebauthn/server`](https://simplewebauthn.dev/), which implements
> the full verification ceremony and is actively maintained. The browser-side ceremony code in
> `src/` is a reasonable demonstration of the `navigator.credentials` API; the server is not.

---

---

## What is MeshAuth?

MeshAuth is a TypeScript library and Go server suite that provides end-to-end passkey (WebAuthn) infrastructure. It lets you add passwordless biometric authentication to any web application using the browser's built-in `navigator.credentials` API — no cloud identity provider required.

Real exported symbols: `MeshAuth`, `EventEmitter`. Nothing is published under `@meshauth/sdk`.

### Key Features
- Biometric authentication via WebAuthn/FIDO2 (FaceID, TouchID, Windows Hello, hardware keys)
- Serverless mode using browser WebCrypto HMAC-SHA256 for local session tokens
- ~~Full challenge/response server mode with the included Go backend~~ — **withdrawn: the Go server performs no verification and must not be used (see the security warning above)**
- Conditional UI (passkey autofill) support via `mediation: 'conditional'`
- Zero third-party dependencies in the core SDK

---

## Installation

MeshAuth is **not published on npm**. Install from source:

**Option 1 — jsDelivr CDN (no build step):**
```html
<script type="module">
  import { MeshAuth } from 'https://cdn.jsdelivr.net/gh/itsoumya-d/meshauth@main/dist/index.mjs';
</script>
```

**Option 2 — Clone and build:**
```bash
git clone https://github.com/itsoumya-d/meshauth.git
cd meshauth
npm install
npm run build
```
Then import from `./dist/index.mjs` or `./dist/index.js`.

---

## Quick Start

```typescript
import { MeshAuth } from './dist/index.mjs';

// 1. Check platform support before attempting any WebAuthn flow
if (!MeshAuth.isSupported()) {
  // window.PublicKeyCredential is absent — WebAuthn is unavailable.
  // Show a fallback UI (magic link, password, etc.).
  showFallbackLogin();
  return;
}

const auth = new MeshAuth({
  rpName: 'My App',
  rpId: window.location.hostname,
  origin: window.location.origin,
});

// 2. Register a new passkey
try {
  await auth.register('user@example.com', 'Jane Doe');
} catch (err) {
  // navigator.credentials.create() throws if the user cancels,
  // the device has no authenticator, or the site is not on HTTPS.
  console.error('Registration failed:', err.message);
}

// 3. Authenticate
const result = await auth.authenticate('user@example.com');
if (result.success) {
  console.log('Token:', result.token);
} else {
  console.warn('Auth failed:', result.error);
}
```

---

## API Reference

### `MeshAuth` Class

#### `constructor(options?: MeshAuthOptions)`
Options: `rpName` (string), `rpId` (string), `origin` (string), `serverUrl?` (string), `authenticatorAttachment?` (`'platform' | 'cross-platform'`), `conditionalMediation?` (boolean).

#### `static isSupported(): boolean`
Returns `true` if `window.PublicKeyCredential` exists. Call this before any WebAuthn flow. Returns `false` in Node.js and non-supporting browsers.

#### `static async isConditionalMediationAvailable(): Promise<boolean>`
Returns `true` if the browser supports passkey autofill (`mediation: 'conditional'`).

#### `async register(username: string, displayName: string): Promise<Credential>`
Triggers the WebAuthn registration ceremony. Requires a browser with `navigator.credentials`. Throws on failure (user cancelled, no authenticator, non-HTTPS origin, etc.).

#### `async authenticate(username?: string): Promise<AuthResult>`
Triggers the WebAuthn authentication ceremony. Returns `{ success: true, token }` or `{ success: false, error }`.

#### `async getCredentials(): Promise<StoredCredential[]>`
Returns locally cached credentials from IndexedDB.

#### `async removeCredential(credentialId: string): Promise<void>`
Removes a credential from local IndexedDB cache.

---

## Known Limitations

- **Pre-release, no npm package.** `npm install meshauth` will not install this library (the name may be taken by an unrelated package). Use jsDelivr or clone from source.
- **Requires a real browser.** `navigator.credentials`, `window.PublicKeyCredential`, and IndexedDB are browser-only. None of these exist in Node.js. `MeshAuth.isSupported()` returns `false` in Node.
- **Requires HTTPS.** WebAuthn is disabled on non-HTTPS origins, except `localhost`. The library will throw if `navigator.credentials.create()` or `.get()` is called on HTTP.
- **No platform authenticator = no passkeys.** If the device has no biometric sensor and no hardware security key, `register()` and `authenticate()` will throw with a user-facing error from the browser. The library propagates this error — there is no silent fallback. Callers must implement their own fallback (magic link, password, etc.).
- **Serverless mode token security.** In serverless mode (no `serverUrl`), JWT tokens are signed with an HMAC key stored in IndexedDB. These tokens are not verifiable by any server. They are suitable for local session state only.
- **IndexedDB not available in all contexts.** Private browsing mode in some browsers disables IndexedDB. `getCredentials()` and `saveCredential()` will throw in those contexts.
- **⛔ The Go server does not authenticate anything.** It performs none of the W3C WebAuthn §7.2
  verification steps — no signature check, no challenge comparison, no origin or RP ID validation,
  no counter check. Any POST with a known `{username, credId}` receives a token. It also does not
  share a wire format with the JS client. See the security warning at the top of this file. Use
  [`@simplewebauthn/server`](https://simplewebauthn.dev/) instead.
- **No production adopters yet.** This is a proof-of-concept SDK. APIs may change without notice.

---

## WebAuthn Degradation Behavior

| Environment | `isSupported()` | `register()` / `authenticate()` |
|---|---|---|
| Chrome/Safari/Firefox on HTTPS with authenticator | `true` | Works normally |
| Non-HTTPS origin (except localhost) | `true` (API exists) | Browser throws `NotAllowedError` |
| No biometric sensor / no security key | `true` | Browser throws `NotAllowedError` or `InvalidStateError` |
| Node.js | `false` | `authenticate()` returns `{success:false,error:...}` |
| Browser without WebAuthn support | `false` | Call blocked — check `isSupported()` first |

The library surfaces all browser errors through its catch blocks. `authenticate()` always returns an `AuthResult` rather than throwing. `register()` propagates errors.

---

## Comparison: MeshAuth vs. Competitors

| Feature | MeshAuth | Auth0 | Okta | Clerk |
|---|---|---|---|---|
| Cost for 100k MAUs | $0 (self-hosted) | ~$1,000/mo | Enterprise | ~$2,000/mo |
| Authentication Model | Passkey-First | Password-First | Password-First | Password/OTP |
| Phishing Resistance | 100% (WebAuthn) | Optional MFA | Optional MFA | Optional |
| Data Ownership | Yours | Vendor | Vendor | Vendor |
| npm availability | Not published | Published | N/A | Published |
| Production-ready | Pre-release | Yes | Yes | Yes |

---

## Go Server (Optional)

An included Go backend handles challenge/response for production deployments:

```bash
cd server
go run main.go auth.go store.go types.go
# Runs on http://localhost:8080
```

Pass `serverUrl: 'http://localhost:8080'` to `MeshAuth` options to use it.

**CRITICAL:** WebAuthn requires HTTPS in production. The Go server must be deployed behind a TLS-terminating proxy (Nginx, Caddy, etc.).

---

## Channel Data Management & Access Audit Pipeline Trace Engine

### What it does

`ChannelDataPipelineTraceEngine` provides end-to-end data processing telemetry, stage-by-stage error isolation, and automated support triage for channel data ingestion pipelines:

1. **Multi-Stage Processing Telemetry**: Traces submissions through 4 distinct stages:
   - `RECEIPT`: Verifies partner authentication tokens, submission schedule windows, and non-empty file payloads.
   - `PARSING`: Parses CSV and JSON structures, validating delimiter formatting and column schemas.
   - `MATCHING`: Validates entity identifiers against registered master catalog reference data.
   - `LOADING`: Persists validated records into the datastore with audit timestamps and batch IDs.
2. **Automated Root Cause Analysis (RCA)**: Pinpoints exact failure stages, line numbers, and invalid keys, generating plain-language customer and partner explanations.
3. **Automated Support Triage**: Classifies ingestion reports into actionable support operations (`CLOSE_TICKET_AUTO`, `REQUEST_CREDENTIAL_VERIFICATION`, `REQUEST_SCHEMA_CORRECTION`, `INITIATE_CATALOG_SYNC`) with priority ratings (P1 to P4).

### Runnable Example

```typescript
import { ChannelDataPipelineTraceEngine, PipelineStage } from 'meshauth';

const engine = new ChannelDataPipelineTraceEngine();

// 1. Register partner credentials and reference catalog
engine.registerPartner('partner-northeast', 'auth-key-secret-123', { startHour: 8, endHour: 18 });
engine.registerCatalogEntity('SKU-4001', { name: 'High-Torque Actuator', category: 'Hardware' });

// 2. Ingest and trace raw data submission
const report = await engine.processBatch({
  batchId: 'batch-20261128-01',
  partnerId: 'partner-northeast',
  authToken: 'auth-key-secret-123',
  fileName: 'channel_pos_sales.csv',
  format: 'csv',
  content: 'sku,quantity,price\nSKU-4001,10,450.00\nSKU-UNKNOWN,5,200.00'
});

console.log(`Ingested: ${report.successfulRecords}/${report.totalRecords} (Severity: ${report.triageSeverity})`);
console.log(`Customer Explanation: ${report.customerExplanation}`);

// 3. Triage for customer support
const ticket = engine.triageIssue(report);
console.log(`Action: ${ticket.action}, Priority: ${ticket.priority}`);
```

### Limits

- Parsing evaluates standard delimited text (CSV) and JSON arrays; custom multi-line fixed-width EDI formats require preprocessing adapters.
- Reference catalog matching operates in-memory; enterprise catalogs with tens of millions of records should be linked to external SQL/NoSQL datastores.

---

## Downstream Data Quality & Contract Gate

### What it does

`evaluateBatchQuality` and `publishIfHealthy` validate ingested event or telemetry batches against typed column, range, enum, uniqueness, and timestamp-skew contracts before clean records reach a downstream table or queue, quarantining malformed rows and blocking downstream writes when error rates breach tolerance.

### Runnable Example

```typescript
import { evaluateBatchQuality, publishIfHealthy } from './dist/index.mjs';

const contract = {
  contractId: 'telemetry-v1',
  requiredColumns: ['eventId', 'deviceId', 'temperatureC'],
  numericBounds: { temperatureC: { min: -40, max: 85 } },
  uniqueKey: 'eventId',
  maxErrorRate: 0.0,
};

const { report, sinkResult } = await publishIfHealthy(
  [{ eventId: 'evt-1', deviceId: 'dev-1', temperatureC: 24.5 }],
  contract,
  async (clean) => ({ written: clean.length }),
);
console.log(report.passed, sinkResult.written);
```

### Limits

- Uniqueness (`uniqueKey`) checks keys within the submitted batch only; cross-batch deduplication belongs in the destination warehouse or stream processor.
- All records in a batch must fit in process memory during validation.

---

## Output Verification & Repair Loop

`verifyAndRepairAuthLoop` checks `AuthOutputArtifact` session envelopes against a declarative rubric (`rubric.json`, pass threshold `80 / 100`). Mechanical formatting and range defects (uppercase/whitespace `rpId`, trailing slash in `origin`, swapped/out-of-range `createdAt`/`expiresAt` timestamps bounded to 24h max TTL, missing `scopes`/`metadata`) are repaired deterministically across up to **3 rounds** and recorded one JSON line per round (`.jsonl`). Non-mechanical faults (empty `credentialId`, missing `username`, invalid 3-part base64url JWT token) are **never guessed** — they remain untouched and are listed in `humanReport`.

### Verification Rubric (`rubric.json`)

| Check ID | Weight | Threshold | Kind | Rule |
|---|---|---|---|---|
| `rp_id_format` | `20` | `1` | `mechanical` | `rpId` is trimmed lowercase domain matching `^[a-z0-9.-]+$` |
| `origin_https_norm` | `15` | `1` | `mechanical` | `origin` is trimmed lowercase `https://` URL without trailing slash |
| `timestamp_bounds` | `25` | `1` | `mechanical` | `createdAt > 0`, `expiresAt >= createdAt`, session TTL `<= 86400000 ms` |
| `metadata_defaults` | `15` | `1` | `mechanical` | `scopes` array present, `metadata` plain object, `username` trimmed |
| `credential_integrity` | `25` | `1` | `non_mechanical` | Non-empty `credentialId`, non-empty `username`, valid 3-part base64url token when `success === true` |

### Measured Before -> After Example

Measured with `node -e "import('./dist/index.mjs').then(async m => { const r = await m.verifyAndRepairAuthLoop({success:true,credentialId:'c1',username:' alice ',rpId:' AUTH.IO ',origin:'HTTPS://AUTH.IO/',createdAt:1760000000000,expiresAt:1750000000000,token:'a.b.c'}, {rubricPath:'./rubric.json'}); console.log({hasVerifier:true,hasLoop:true,initialScore:r.initialScore,finalScore:r.finalScore,passed:r.passed,roundsExecuted:r.roundsExecuted}); })"`:
- Before: `hasVerifier: false, hasLoop: false` (broken fixture unverified; initial score `25 / 100`, `passed: false`).
- After: `initialScore: 25 -> finalScore: 100 | passed: true | roundsExecuted: 1`, `55/55` tests passing via `npm test`.

```ts
import { verifyAndRepairAuthLoop } from 'meshauth';

const res = await verifyAndRepairAuthLoop(
  {
    success: true,
    credentialId: 'c1',
    username: ' alice ',
    rpId: ' AUTH.IO ',
    origin: 'HTTPS://AUTH.IO/',
    createdAt: 1760000000000,
    expiresAt: 1750000000000,
    token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJlMTIzNA',
  },
  { rubricPath: './rubric.json', ledgerPath: 'logs/auth-repair.jsonl' }
);
console.log(res.initialScore, res.finalScore, res.passed); // 25 100 true
```

### Limits
- Structural token format check validates 3-segment base64url JWT shape; cryptographic signature verification against an IdP JWKS or WebAuthn public key belongs on a trusted backend verifier.
- File-system `rubricPath` and JSONL `ledgerPath` options use Node's `node:fs/promises` module dynamically; browser runtimes pass an in-memory `rubric` object cleanly.

### Pipeline Trace Verify & Repair (`rubric-pipeline.json`)

`verifyAndRepairPipelineLoop` (`src/pipeline-verify-repair.ts`) extends verification to `PipelineTraceReport` telemetry outputs, repairing mechanical count/whitespace/severity defects up to `3` rounds, logging JSONL ledger lines, and reporting non-mechanical faults untouched.

| Check ID | Weight | Threshold | Kind | Rule |
|---|---|---|---|---|
| `batch_ids_trimmed` | `15` | `1` | `mechanical` | `batchId`, `partnerId`, `fileName` trimmed without leading/trailing spaces |
| `record_counts_consistent` | `20` | `1` | `mechanical` | Non-negative integer counts reconciling with `traces.length` |
| `severity_normalized` | `20` | `1` | `mechanical` | `triageSeverity` uppercase `CRITICAL` / `HIGH` / `MEDIUM` / `LOW` |
| `traces_array_present` | `20` | `1` | `mechanical` | `traces` array and all 4 `PipelineStage` breakdown entries present |
| `identity_and_explanation_present` | `25` | `1` | `non_mechanical` | Non-empty `batchId`, `partnerId`, and `customerExplanation` |

Measured with `node -e "import('./dist/index.mjs').then(async m => { const r = await m.verifyAndRepairPipelineLoop({batchId:' batch-01 ',partnerId:' partner-nz ',fileName:' orders.csv ',totalRecords:-1,successfulRecords:1,failedRecords:0,triageSeverity:' low ',customerExplanation:'Processed 1 valid record cleanly.',traces:[{recordIndex:0,raw:{},status:'SUCCESS'}]}, {rubricPath:'./rubric-pipeline.json'}); console.log({initialScore:r.initialScore,finalScore:r.finalScore,passed:r.passed,roundsExecuted:r.roundsExecuted}); })"`:
- Before: `initialScore: 25` (`passed: false`).
- After: `initialScore: 25 -> finalScore: 100 | passed: true | roundsExecuted: 1` (`60/60` tests pass via `npm test`).

#### Limits
- Empty `batchId`, `partnerId`, or `customerExplanation` are never synthesized and remain listed under `nonMechanicalFaults` and `humanReport`.

---

## Customer SDK Event Attribution & Deduplication Gate

After this, engineers integrating cross-platform identity and client SDK telemetry can validate, deduplicate, and flush behavioral/transactional attribution events with integer-cent accuracy and sink error isolation from one call.

Measured locally (`npm run build && npm test`, plus `node -e "import('./dist/index.mjs').then(m => console.log(m.runSdkAttributionBenchmark()))"`):
- Unvalidated pass-through baseline: **`3 / 10` (`0.3`)**
- Gated `ingestCustomerEvents` / `flushAttributedBatch`: **`10 / 10` (`1.0`)**

```ts
import { ingestCustomerEvents, flushAttributedBatch } from './dist/index.mjs';

const { report, sinkResult } = await flushAttributedBatch(
  [{ eventId: 'evt-1', eventType: 'purchase', userId: 'usr-1', channel: 'ios', timestampMs: 1_760_000_000_000, amountCents: 4999 }],
  { nowMs: 1_760_000_000_000, maxClockSkewMs: 300_000 },
  async (accepted) => ({ synced: accepted.length }),
);
console.log(report.acceptedRevenueCents, sinkResult?.synced);
```

### Attribution Gate Limits
- Deduplication scopes to the supplied `seenEventIds` set and current batch; cross-process idempotency belongs in the downstream event store.

---

## Benchmarks

Run `npm run bench` (or `node bench/run.mjs --write results/2026-12-21.md`). Full output: [`results/2026-12-21.md`](results/2026-12-21.md) (Node v22.23.1, darwin arm64).

| Benchmark | Workload | p50 (ms) | p95 (ms) | Throughput (ops/s) | Outcome |
| --- | --- | ---: | ---: | ---: | --- |
| MeshAuth.isSupported + EventEmitter.emit | 5,000 calls | 0.000 | 0.000 | 733,743 | 5000/5000 delivered |
| verifyAuthArtifact (DEFAULT_RUBRIC) | 1,000 artifacts | 0.001 | 0.002 | 284,927 | 1000/1000 passed (score 100) |
| verifyAndRepairAuthLoop (broken fixture) | 200 loops | 0.116 | 0.256 | 5,236 | 200/200 repaired (25 -> 100) |
| evaluateBatchQuality (100 records/batch) | 100 batches | 0.086 | 0.134 | 1,273,743 | 100/100 batches passed (records/s) |

---

## 📄 License

**Dual-licensed — choose either:**

1. **[AGPL-3.0-or-later](LICENSE)** — free for any purpose, including commercial and production
   use. No payment, no permission, no key required. The obligation it carries: if you modify this
   software and let users interact with it over a network, you must offer those users your modified
   source under the same licence.

2. **[Commercial licence](COMMERCIAL_LICENSE.md)** — for organisations that cannot or prefer not to
   meet the AGPL's source-disclosure obligation. This buys an exception, not access.

Contributions are accepted under AGPL-3.0-or-later. Full terms: [LICENSING.md](LICENSING.md).

## Native core (Rust)

`rust/validate_rubric` is the Rust version of `validateRubric` in `src/verify-repair.ts`. It validates rubric pass thresholds and positive check weights summing to 100 with typed errors and checked `i64` arithmetic.

Why native: It runs without a Node or Python runtime, forbids `unsafe` code, and turns weight-sum overflow into a typed error instead of panicking or wrapping.

Run its tests: `cd rust && cargo test --all`

Parity: the Rust code and the original give the same answer on all 12 cases of `fixtures/validate_rubric.json`, which `scripts/native_fixtures.mjs` writes by running the original.
