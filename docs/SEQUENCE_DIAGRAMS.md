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
    Health-->>Dashboard: Configured, Missing, Placeholder, Healthy, or Unavailable only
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

## C. Future Outlook Email Ingestion Flow

This is future planned architecture. It is not implemented in Subfeature 2.2, Subfeature 2.2.1, or Subfeature 2.3.

```mermaid
sequenceDiagram
    autonumber
    participant Scheduler as Ingestion Scheduler
    participant Repository as Credential Repository
    participant State as Credential State Machine
    participant Graph as Microsoft Graph Client
    participant SourceRecords as Source Record Store
    participant Extraction as Task Extraction Engine
    participant Deduplication as Deduplication Engine
    participant Tasks as Task Register
    participant Audit as Audit Logger

    Scheduler->>Repository: Load safe credential metadata
    Repository-->>Scheduler: Active or Pending Refresh status
    Scheduler->>State: Validate transition if refresh is needed
    State-->>Scheduler: Approved transition or typed rejection
    Scheduler->>Graph: Request Outlook messages with decrypted token
    Graph-->>Scheduler: Email payloads
    Scheduler->>SourceRecords: Store raw and normalized source records
    SourceRecords->>Extraction: Send normalized text
    Extraction-->>Deduplication: Structured task candidates
    Deduplication-->>Tasks: Create or update task register
    Tasks->>Audit: Record task creation or update
```
