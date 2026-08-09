# Sequence Diagrams

These diagrams document PharmDIQ integration flows. They are architecture documentation only; they do not imply that future ingestion flows are already implemented.

## A. Microsoft OAuth Login and Token Persistence Flow

```mermaid
sequenceDiagram
    autonumber
    actor Founder
    participant Dashboard as PharmDIQ Dashboard
    participant OAuth as Microsoft OAuth
    participant Callback as OAuth Callback Route
    participant Encryption as EncryptionService
    participant State as Credential State Machine
    participant Repository as Credential Repository
    participant Audit as Audit Logger
    participant Health as Health Check

    Founder->>Dashboard: Start Microsoft connection
    Dashboard->>OAuth: Redirect with read-only scopes
    OAuth-->>Callback: Return authorization code
    Callback->>OAuth: Exchange code for tokens
    OAuth-->>Callback: Return token response
    Callback->>Encryption: Encrypt access and refresh tokens
    Encryption-->>Callback: Versioned encrypted payload
    Callback->>State: Validate credential transition
    State-->>Callback: Active credential state and audit event
    Callback->>Repository: Save encrypted credential metadata
    Repository->>Audit: Record credential saved
    Dashboard->>Health: Request safe readiness status
    Health-->>Dashboard: Configured, Missing, Placeholder, Mock, Mocked, Healthy, or Unavailable only
```

## B. Microsoft Graph Client SDK Request Boundary

Subfeature 2.3 implements this reusable transport boundary only. It does not retrieve Outlook email, calendar events, Teams data, OneDrive files, SharePoint content, Planner tasks, or source records.

```mermaid
sequenceDiagram
    autonumber
    participant Service as Future Microsoft 365 Service
    participant Client as Microsoft Graph Client SDK
    participant Repository as Credential Repository
    participant State as Credential State Machine
    participant Graph as Microsoft Graph API
    participant Logger as Safe Logger

    Service->>Client: request(userId, accountId, method, relative path, correlationId)
    Client->>Repository: Locate encrypted Microsoft Graph credential
    Repository-->>Client: Safe metadata and server-side decrypted token
    Client->>State: Check expiry and refresh boundary
    State-->>Client: Active or Pending Refresh placeholder
    Client->>Graph: HTTPS request with bearer token
    Graph-->>Client: Typed response, retryable error, or throttling response
    Client->>Logger: Safe event without tokens or auth headers
    Client-->>Service: Typed data or safe typed error
```

## C. Outlook Email Preview and Source Record Persistence Flow

Subfeature 2.5 extends metadata-only Outlook retrieval into immutable source record persistence. It does not retrieve full email bodies, mutate the mailbox, perform AI task extraction, or deduplicate against the task register.

```mermaid
sequenceDiagram
    autonumber
    participant Orchestrator as Ingestion Orchestrator
    participant Service as Outlook Email Retrieval Service
    participant GraphClient as Microsoft Graph Client SDK
    participant Repository as Credential Repository
    participant Graph as Microsoft Graph /me/messages
    participant Normalizer as Email Metadata Normalizer
    participant SourceService as Source Record Service
    participant SourceRepo as Source Record Repository
    participant Health as Health Check

    Orchestrator->>Service: Retrieve recent email previews with limit and correlation ID
    alt Mock mode
        Service-->>Orchestrator: Safe mocked normalized previews
    else Live mode
        Service->>GraphClient: Paginate /me/messages with selected metadata fields
        GraphClient->>Repository: Load encrypted credential boundary
        Repository-->>GraphClient: Server-side token material only
        GraphClient->>Graph: Read-only Mail.Read request
        Graph-->>GraphClient: Metadata and bodyPreview only
        GraphClient-->>Service: Typed page results
        Service->>Normalizer: Normalize sender, recipients, preview, and safe metadata
        Normalizer-->>SourceService: Normalized outlook_email previews
        SourceService->>SourceRepo: Check provider, source type, external ID, and internet message ID
        alt Duplicate found
            SourceRepo-->>SourceService: Existing immutable source record
            SourceService->>SourceRepo: Update duplicate metadata only
        else New source
            SourceService->>SourceRepo: Store immutable source record
        end
        SourceService-->>Orchestrator: Stored or Duplicate persistence results
    end
    Orchestrator-->>Health: Persistence mode remains safe status only
```

## D. Future Outlook Email Ingestion Flow

This is future planned architecture beyond the in-memory Audit Logging Framework. Task creation, trace persistence, deduplication outcome persistence, durable audit persistence, review queues, automatic merges, and external actions are not implemented in Subfeature 2.8.

```mermaid
sequenceDiagram
    autonumber
    participant Scheduler as Ingestion Scheduler
    participant Repository as Credential Repository
    participant State as Credential State Machine
    participant Graph as Microsoft Graph Client
    participant SourceRecords as Source Record Store
    participant PromptBuilder as Prompt Builder
    participant Gateway as AI Gateway
    participant Extraction as Task Candidate Extractor
    participant Confidence as Confidence Engine
    participant Explainability as Explainability Engine
    participant Deduplication as Deduplication Engine
    participant AuditFramework as Audit Logging Framework
    participant Review as Future Human Review Queue
    participant Tasks as Task Register
    participant Audit as Audit Logger

    Scheduler->>Repository: Load safe credential metadata
    Repository-->>Scheduler: Active or Pending Refresh status
    Scheduler->>State: Validate transition if refresh is needed
    State-->>Scheduler: Approved transition or typed rejection
    Scheduler->>Graph: Request Outlook messages with decrypted token
    Graph-->>Scheduler: Email payloads
    Scheduler->>SourceRecords: Store immutable source records
    SourceRecords->>Extraction: Send immutable source record reference
    Extraction->>PromptBuilder: Build future versioned extraction prompt package
    PromptBuilder-->>Extraction: Safe prompt package with source IDs and correlation ID
    Extraction->>Gateway: Request structured task candidate output
    Gateway-->>Extraction: Provider-agnostic validated AI response
    Gateway->>AuditFramework: Build and validate AIGatewayInvoked event in memory
    Extraction->>Confidence: Evaluate confidence bands and business rules
    Confidence->>Explainability: Prepare in-memory decision trace
    Confidence->>AuditFramework: Build and validate ConfidenceEvaluated event in memory
    Explainability-->>Extraction: Explanation metadata; no trace persistence
    Extraction-->>Deduplication: Advisory reviewed task candidates
    Deduplication->>AuditFramework: Build and validate DeduplicationEvaluated event in memory
    Deduplication-->>Review: In-memory recommendations; no persistence
    Review-->>Tasks: Future approved task creation or update only
    Tasks->>Audit: Future task creation or update audit event
```

## E. AI Gateway Provider Boundary

Subfeature 2.6.1 implements this provider-agnostic access layer with mock-only runtime behavior. It does not implement prompt building, task extraction, task record creation, task deduplication, or live AI provider calls.

```mermaid
sequenceDiagram
    autonumber
    participant Service as Future Business Service
    participant PromptBuilder as Prompt Builder
    participant Gateway as AI Gateway
    participant Registry as Provider Registry
    participant Mock as MockAIProvider
    participant Placeholder as Live Provider Placeholder
    participant Health as Health Check

    Service->>PromptBuilder: Build safe versioned prompt package
    PromptBuilder-->>Service: Redacted prompt package with source IDs and correlation ID
    Service->>Gateway: generateStructuredOutput, generateSummary, or classifyContent
    Gateway->>Registry: Resolve requested provider
    alt Mock provider
        Registry-->>Gateway: Deterministic mock provider
        Gateway->>Mock: Execute deterministic mock request
        Mock-->>Gateway: Structured mock response without raw input
        Gateway-->>Service: Safe AI Gateway response with correlation ID
    else Live provider placeholder
        Registry-->>Gateway: Placeholder provider
        Gateway-->>Service: Safe provider unavailable error
    end
    Health->>Registry: Read provider readiness only
    Registry-->>Health: Healthy, Mock, Placeholder, Configured, Missing, or Unavailable status
```

## F. Prompt Builder Framework

Subfeature 2.6.2 implements prompt preparation only. It does not call AI providers, implement AI Task Candidate Extraction, create Task records, or deduplicate tasks.

```mermaid
sequenceDiagram
    autonumber
    participant Service as Future AI Workflow
    participant Builder as Base Prompt Builder
    participant Versioning as Prompt Versioning
    participant Sanitizer as Prompt Sanitizer
    participant Package as Prompt Package

    Service->>Builder: buildPrompt(useCase, sourceRecordIds, content, metadata, correlationId)
    Builder->>Builder: validatePromptInput
    Builder->>Sanitizer: sanitizeInput and redactSensitiveMetadata
    alt Unsafe raw payload
        Sanitizer-->>Builder: Reject unsafe provider or credential payload
        Builder-->>Service: Safe validation error
    else Safe prompt input
        Builder->>Versioning: getPromptVersion
        Versioning-->>Builder: Stable prompt version
        Builder->>Package: Assemble system instructions, user instructions, input summary, source IDs
        Package-->>Service: Prompt package for future gateway call
    end
```

## G. AI Task Candidate Extraction

Subfeature 2.6.3 implements in-memory Task Candidate Extraction. Subfeature 2.6.4 adds confidence, explainability, business rules, and in-memory AI Decision Trace preparation. These flows do not create Task records, deduplicate tasks, persist traces, mutate Source Records, modify Outlook, send email, update calendars, call live AI providers, or deploy.

```mermaid
sequenceDiagram
    autonumber
    participant Orchestrator as Future Extraction Orchestrator
    participant SourceRepo as Source Record Repository
    participant Extractor as Task Candidate Extractor
    participant PromptBuilder as Task Extraction Prompt Builder
    participant Gateway as AI Gateway
    participant Mock as MockAIProvider
    participant Validator as Task Candidate Validator
    participant Confidence as Confidence Engine
    participant Rules as Business Rule Validator
    participant Explainability as Explainability Engine
    participant Trace as AI Decision Trace

    Orchestrator->>SourceRepo: Load stored source records by ID or user scope
    SourceRepo-->>Extractor: Immutable SourceRecord values
    Extractor->>PromptBuilder: Build safe prompt package from source metadata and preview
    PromptBuilder-->>Extractor: Redacted prompt package with source ID and correlation ID
    Extractor->>Gateway: generateStructuredOutput with TaskCandidate schema
    Gateway->>Mock: Execute deterministic mock provider by default
    Mock-->>Gateway: Mock structured response
    Gateway-->>Extractor: Safe gateway response metadata
    Extractor->>Extractor: Analyze explicit tasks, follow-ups, approvals, deadlines, risk, and uncertainty
    Extractor->>Validator: Validate required fields, allowed values, dates, confidence, and source linkage
    Validator-->>Extractor: Valid advisory TaskCandidate
    Extractor->>Confidence: Normalize score and assign confidence band
    Confidence->>Rules: Apply evidence, due date, owner, escalation, approval, and compliance rules
    Rules-->>Confidence: Warnings and human review flags
    Confidence->>Explainability: Send evaluated candidate metadata
    Explainability->>Trace: Build in-memory AI Decision Trace
    Trace-->>Explainability: Trace metadata without persistence
    Explainability-->>Extractor: Explanation metadata and review readiness
    Extractor-->>Orchestrator: In-memory TaskCandidate results; no Task records, deduplication, or trace persistence
```

## H. Confidence and Explainability Engine

Subfeature 2.6.4 implements confidence and explainability evaluation for AI-generated Task Candidates. It prepares candidates for future human review but does not persist decision traces, create Task records, deduplicate tasks, or mutate external systems.

```mermaid
sequenceDiagram
    autonumber
    participant Extractor as Task Candidate Extractor
    participant Confidence as Confidence Engine
    participant Rules as Business Rule Validator
    participant Explainability as Explainability Engine
    participant Trace as AI Decision Trace
    participant Review as Future Human Review Queue

    Extractor->>Confidence: Evaluate TaskCandidate with source evidence metadata
    Confidence->>Confidence: Normalize score and assign Very High, High, Medium, or Low band
    Confidence->>Rules: Apply business rules and confidence caps
    Rules-->>Confidence: Warnings, validation status, and human review flags
    Confidence->>Explainability: Send evaluated confidence and candidate metadata
    Explainability->>Trace: Create in-memory decision trace
    Trace-->>Explainability: Trace ID, source IDs, prompt version, model metadata, rules, warnings
    Explainability-->>Extractor: Structured rationale for future review
    Extractor-->>Review: Future reviewed candidate handoff only; not implemented
```

## I. Task Deduplication Engine

Subfeature 2.7 implements deterministic advisory Task Deduplication. It compares Task Candidates against task-like records, mock fixtures, source relationships, and other candidates in the same extraction batch. It does not create or update Task records, merge candidates, persist outcomes, mutate Source Records, modify Outlook, send email, update calendars, call AI providers, or deploy.

```mermaid
sequenceDiagram
    autonumber
    participant Orchestrator as Future Candidate Orchestrator
    participant Candidates as Task Candidates
    participant Records as Task-like Records
    participant Dedup as Task Deduplication Engine
    participant Similarity as Similarity Engine
    participant ReviewRules as Human Review Rules
    participant Review as Future Human Review Queue

    Orchestrator->>Dedup: Send Task Candidates, task-like records, and safe source metadata
    Dedup->>Candidates: Compare candidates within extraction batch
    Dedup->>Records: Compare against existing task-like records or mock fixtures
    Dedup->>Similarity: Score source, conversation, message, title, action, owner, dates, context, dependencies, stakeholders
    Similarity-->>Dedup: Deterministic similarity evidence and confidence band
    Dedup->>ReviewRules: Evaluate medium similarity, conflicts, updates, related items, high risk, and low confidence
    ReviewRules-->>Dedup: Human review flags and reasons
    Dedup-->>Orchestrator: In-memory advisory outcomes only
    Orchestrator-->>Review: Future review handoff only; not implemented
```

## J. Audit Logging Framework

Subfeature 2.8 implements provider-agnostic in-memory audit logging for AI and workflow decisions. It builds, validates, and accepts safe audit events without durable persistence, review queues, Task mutation, Source Record mutation, Outlook changes, calendar changes, email sending, external system calls, or deployment.

```mermaid
sequenceDiagram
    autonumber
    participant Component as AI or Workflow Component
    participant Builder as Audit Event Builder
    participant Validator as Audit Validator
    participant Service as In-memory Audit Service
    participant Persistence as Future Durable Audit Store
    participant Health as Health Check

    Component->>Builder: Provide event type, action, request ID, correlation ID, safe IDs, status, warnings
    Builder->>Builder: Populate timestamp, provider, component, category, actor, safe defaults
    Builder->>Validator: Validate audit event structure and safety
    alt Unsafe event
        Validator-->>Component: Safe validation error without secret echo
    else Safe event
        Validator-->>Service: Validated audit event
        Service-->>Component: Accepted response with in_memory persistence status
    end
    Service--xPersistence: Future durable write not implemented
    Health->>Service: Read audit readiness only
    Service-->>Health: Healthy, Configured, Placeholder, or Unavailable status only
```

## K. Mock-First Integration Testing Framework

Subfeature 2.9 implements deterministic integration tests for Phase 2 domain boundaries. This is not end-to-end workflow testing. Tests use fixtures, mock providers, and in-memory services only; they do not call live Microsoft Graph, live AI providers, production databases, Outlook, calendars, email, or deployment systems.

```mermaid
sequenceDiagram
    autonumber
    participant Tests as Integration Test Runner
    participant Fixtures as Deterministic Fixtures
    participant SourceRepo as In-memory Source Repository
    participant Prompt as Prompt Builder
    participant Gateway as AI Gateway Mock Provider
    participant Extractor as Task Candidate Extractor
    participant Intelligence as Confidence and Explainability
    participant Dedup as Task Deduplication Engine
    participant Audit as In-memory Audit Service
    participant Health as Health API and Dashboard

    Tests->>Fixtures: Load synthetic source, candidate, AI, deduplication, audit, and unsafe-marker fixtures
    Tests->>SourceRepo: Store mock Source Record in memory
    Tests->>Prompt: Build safe prompt package from Source Record metadata
    Prompt-->>Tests: Prompt package with safe metadata, source IDs, and correlation ID
    Tests->>Gateway: Invoke deterministic mock provider through AI Gateway
    Gateway-->>Extractor: Safe mock response with provider and model metadata
    Extractor-->>Tests: Advisory Task Candidate only
    Tests->>Intelligence: Evaluate confidence, explainability, business rules, and decision trace
    Intelligence-->>Tests: Human review flags and in-memory trace metadata
    Tests->>Dedup: Evaluate advisory deduplication outcomes
    Dedup-->>Tests: In-memory outcome only; no merge or persistence
    Tests->>Audit: Build, validate, and accept audit events in memory
    Audit-->>Tests: Accepted audit responses with in_memory persistence
    Tests->>Health: Verify integration readiness and safe health output
    Health-->>Tests: Healthy, Configured, Placeholder, or Unavailable statuses only
    Tests--xSourceRepo: Assert no Source Record mutation
    Tests--xGateway: Assert no live AI call
    Tests--xAudit: Assert no durable audit or review queue persistence
```

## L. End to End Advisory Workflow Testing

Subfeature 2.9.1 implements deterministic end-to-end workflow tests for the advisory executive intelligence pipeline. Tests use synthetic fixtures, mock providers, and in-memory services only; they do not call live Microsoft Graph, live AI providers, production databases, Outlook, calendars, email, or deployment systems.

## Outlook Calendar Ingestion

```mermaid
sequenceDiagram
    participant Caller
    participant API as Calendar Events API
    participant Calendar as Calendar Retrieval Service
    participant Graph as Microsoft Graph Client
    participant Source as Calendar Source Record Adapter

    Caller->>API: GET with explicit start/end and bounded limits
    API->>Calendar: Retrieve read-only calendarView
    alt mock mode
        Calendar-->>API: Normalized synthetic event previews
    else separately approved live mode
        Calendar->>Graph: GET me/calendarView with Calendars.Read
        Graph-->>Calendar: Bounded provider pages
        Calendar-->>API: Normalized event previews only
    end
    opt persist=true
        API->>Source: Persist immutable occurrences
        Source-->>API: Stored/duplicate/skipped results
    end
    API-->>Caller: Safe previews, persistence status, readiness metadata
```

This flow never writes calendar events, returns attendee lists or bodies, creates Tasks, calls AI providers, or treats mock validation as live tenant readiness.

```mermaid
sequenceDiagram
    autonumber
    participant Tests as E2E Test Runner
    participant Fixtures as Synthetic Workflow Fixtures
    participant SourceRepo as In-memory Source Repository
    participant Prompt as Prompt Builder
    participant Gateway as Controlled Mock AI Gateway
    participant Extractor as Task Candidate Extractor
    participant Confidence as Confidence and Explainability
    participant Dedup as Task Deduplication Engine
    participant Audit as In-memory Audit Service
    participant Health as Health API and Dashboard
    participant External as External Systems

    Tests->>Fixtures: Load happy path, duplicate, update, related, review, security, and failure scenarios
    Tests->>SourceRepo: Store synthetic Outlook-style source evidence in memory
    SourceRepo-->>Tests: Immutable Source Record snapshot
    Tests->>Prompt: Build safe prompt package with source and correlation IDs
    Prompt-->>Tests: Redacted prompt package
    Tests->>Gateway: Return deterministic mock Task Candidate output
    Gateway-->>Extractor: Safe mock response with provider and model metadata
    Extractor-->>Tests: Advisory Task Candidate only
    Tests->>Confidence: Evaluate confidence, explainability, business rules, and warnings
    Confidence-->>Tests: Human review flags and in-memory trace metadata
    Tests->>Dedup: Evaluate advisory deduplication outcome
    Dedup-->>Tests: New, duplicate, update, related, or review outcome in memory
    Tests->>Audit: Build, validate, and accept workflow audit events in memory
    Audit-->>Tests: Audit event IDs and in_memory acceptance
    Tests->>Health: Verify e2e readiness statuses
    Health-->>Tests: Safe status values only
    Tests--xExternal: Assert no Microsoft Graph, Outlook, calendar, email, live AI, Task persistence, review queue, or deployment mutation
```
