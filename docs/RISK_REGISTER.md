# Risk Register

This register tracks known deployment, staging, production, integration, security, and operational risks at the Phase 2 completion gate.

| Risk ID | Risk Title | Severity | Likelihood | Impact | Mitigation | Owner | Status | Related Phase |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R-001 | No staging environment provisioned | High | High | Blocks realistic pre-production validation and client UAT. | Complete staging environment design, approval, and provisioning in a controlled engineering readiness workstream. | Engineering Lead | Open | Engineering Readiness |
| R-002 | No production environment provisioned | High | High | Production deployment cannot be evaluated or executed safely. | Keep production deployment No-Go until infrastructure readiness is approved. | Engineering Lead | Open | Deployment Readiness |
| R-003 | No live Microsoft tenant connected | High | Medium | Live Graph behavior, tenant consent, and mailbox constraints are unvalidated. | Use a dedicated test tenant or test mailbox after approval. | Integration Lead | Open | Microsoft Graph Readiness |
| R-004 | No live Outlook ingestion test | High | Medium | Outlook preview retrieval is validated in mock mode only. | Run read-only live tenant validation in a separately approved phase. | Integration Lead | Open | Microsoft Graph Readiness |
| R-005 | No live AI provider configured | High | Medium | Live provider behavior, cost, latency, rate limits, and output quality are unvalidated. | Keep mock provider default; approve provider-specific testing separately. | AI Lead | Open | AI Provider Readiness |
| R-006 | No production secrets configured | Critical | High | Production and staging cannot run safely without managed secrets. | Document secret inventory, provision through approved secret manager, and review access controls. | Security Lead | Open | Environment Readiness |
| R-007 | No durable audit persistence | High | High | Compliance and traceability evidence is in memory only. | Implement durable audit repository, retention policy, and access controls. | Audit Lead | Open | Audit Readiness |
| R-008 | No review queue persistence | High | High | Human review workflow cannot support durable operational handoff. | Design and implement review queue persistence after approval. | Product Engineering | Open | Approvals |
| R-009 | No Task persistence for AI candidates | High | High | Advisory workflow cannot create or update durable task intelligence records. | Implement approved review-to-task workflow with audit controls. | Product Engineering | Open | Tasks |
| R-010 | Runtime observability backend not configured | High | High | Staging and production incidents would be hard to detect outside local health and CI evidence. | Subfeature 2.12 added structured logging, redaction, metrics catalog, trace helpers, and runbooks; configure runtime backend in future staging work. | Operations Lead | Mitigated in part | Engineering Readiness |
| R-011 | Incident response plan not validated | High | High | Operational response responsibilities exist in draft form but are not proven in staging. | Subfeature 2.12 added an incident response draft; validate escalation, containment, and recovery in staging. | Operations Lead | Mitigated in part | Engineering Readiness |
| R-012 | No rollback validation | High | Medium | Deployment failure recovery is unproven. | Validate rollback in staging before production approval. | Release Lead | Open | Rollback Readiness |
| R-013 | No client UAT | High | High | The client has not validated workflows, wording, risk posture, or executive usability. | Prepare staging UAT plan after staging readiness gates pass. | Product Owner | Open | UAT |
| R-014 | No production RBAC hardening | Critical | High | Production access control is incomplete. | Implement authenticated roles, authorization middleware, and access tests. | Security Lead | Open | Security Hardening |
| R-015 | No production database migration approval | Critical | High | Schema changes cannot be applied safely to production. | Require migration review, backup plan, and rollback plan before production. | Database Owner | Open | Database Readiness |
| R-016 | No performance benchmarking | Medium | Medium | Latency, throughput, and resource requirements are unknown. | Add benchmark scenarios and performance thresholds. | Engineering Lead | Open | Performance Readiness |
| R-017 | Branch protection not enforced from repository settings | Medium | Medium | CI checks and reviews may not be required before merge. | Configure GitHub branch protection after owner approval. | Repository Admin | Open | SDLC Governance |
| R-018 | Staging secrets not provisioned | High | High | Staging cannot safely validate environment-dependent behavior. | Provision staging-only secrets through approved secret manager. | Security Lead | Open | Staging Readiness |
| R-019 | Monitoring and alerting backend not configured | High | High | Errors and failures may go unnoticed in staging or production runtime. | Use the 2.12 observability foundation to select and configure staging-safe logging, metrics, tracing, alerts, and dashboards. | Operations Lead | Open | Engineering Readiness |
| R-020 | Live provider testing could expose sensitive payloads if controls regress | Critical | Medium | Sensitive business or mailbox data could leak to providers. | Keep synthetic or test data only, enforce redaction, and require security review before live testing. | Security Lead | Open | Live Provider Readiness |

## Summary

Production deployment remains No-Go.

Staging deployment remains No-Go until the open staging, secrets, database, monitoring backend, rollback, and approval risks are addressed.

Future staging planning is Conditional Go after explicit approval.

Subfeature 2.12 partially mitigates observability and incident response planning risks, but it does not close runtime monitoring, alerting, rollback validation, staging, production, or UAT risks.
