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

This is future planned architecture. Task extraction and deduplication are not implemented in Subfeature 2.5.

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
    participant Extraction as Future Task Extraction Engine
    participant Deduplication as Deduplication Engine
    participant Tasks as Task Register
    participant Audit as Audit Logger

    Scheduler->>Repository: Load safe credential metadata
    Repository-->>Scheduler: Active or Pending Refresh status
    Scheduler->>State: Validate transition if refresh is needed
    State-->>Scheduler: Approved transition or typed rejection
    Scheduler->>Graph: Request Outlook messages with decrypted token
    Graph-->>Scheduler: Email payloads
    Scheduler->>SourceRecords: Store immutable source records
    SourceRecords->>Extraction: Send source text only in a future approved subfeature
    Extraction->>PromptBuilder: Build future versioned extraction prompt package
    PromptBuilder-->>Extraction: Safe prompt package with source IDs and correlation ID
    Extraction->>Gateway: Request structured task candidate output
    Gateway-->>Extraction: Provider-agnostic validated AI response
    Extraction-->>Deduplication: Structured task candidates
    Deduplication-->>Tasks: Create or update task register
    Tasks->>Audit: Record task creation or update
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
