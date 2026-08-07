# PharmDIQ Product Requirements

## Product Objective

PharmDIQ converts scattered executive communication into structured task intelligence for a founder managing pharmaceutical, healthcare, biotech, investor, vendor, and cross-company priorities.

The product is an executive command center, not a reminder app.

## Primary User

The primary user is a founder or executive leader coordinating multiple regulated or compliance-sensitive companies and business units.

## Core Jobs

1. Capture tasks from Outlook email, Outlook calendar, Microsoft Teams, Zoom, SMS, call logs, documents, meeting notes, transcripts, and manual entry.
2. Normalize every task into a consistent schema with owner, source, context, due date, risk, compliance sensitivity, next action, and audit trail.
3. Update existing tasks progressively instead of creating duplicates.
4. Rank work by urgency, business impact, founder dependency, and compliance sensitivity.
5. Generate a daily founder command report at exactly 8:00 AM local time.
6. Require human approval before any external email, SMS, calendar update, meeting response, reminder, or delegation message is sent.
7. Preserve task history and source references for review.

## Phase 1 Scope

- Executive dashboard.
- Manual task entry.
- Task register and task detail view.
- Daily report UI.
- Approval queue.
- Integration readiness page.
- Settings and audit log pages.
- PostgreSQL schema through Prisma.
- Service scaffolding for AI extraction, deduplication, priority scoring, and report generation.

## Later Phases

This sequence is the canonical product roadmap. Staging and release-readiness work are engineering gates that support the product phases; they do not receive product phase numbers.

- Phase 2: Outlook email and calendar ingestion through Microsoft Graph.
- Phase 3: Teams meeting ingestion and action item extraction.
- Phase 4: Zoom meeting and transcript ingestion.
- Phase 5: SMS and call log ingestion through Twilio.
- Phase 6: AI task extraction, deduplication, scoring, and progressive memory.
- Phase 7: Scheduled 8:00 AM report generation.
- Phase 8: Human approval workflow delivery service.
- Phase 9: Audit hardening, encryption, monitoring, and production deployment.
- Phase 10: Multi-company SaaS administration.

## Success Criteria

- Founder can see today's critical tasks and decisions in under 30 seconds.
- Every task has a clear next action and owner.
- Compliance-sensitive items are clearly flagged.
- Duplicate detection protects the task register from repeated source records.
- No external communication can be sent without explicit approval.
- Audit logs capture task, report, approval, and notification events.
