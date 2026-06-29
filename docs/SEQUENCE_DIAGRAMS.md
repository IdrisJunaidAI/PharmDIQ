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
    Health-->>Dashboard: Configured, Missing, Weak, or Placeholder only
```

## B. Future Outlook Email Ingestion Flow

This is future planned architecture. It is not implemented in Subfeature 2.2 or Subfeature 2.2.1.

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
