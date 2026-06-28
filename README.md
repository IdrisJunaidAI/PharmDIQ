# PharmDIQ
README.md
.env.example
.gitignore
docs/ARCHITECTURE.md
docs/API_KEYS_SETUP.md
docs/SECURITY_MODEL.md
docs/PRODUCT_REQUIREMENTS.md
PharmDIQ
PharmDIQ is an executive task intelligence platform for pharmaceutical, healthcare, and biotech founders who coordinate multiple companies, teams, vendors, investors, and compliance-sensitive priorities.
This repository starts PharmDIQ as a production-oriented Next.js application with a PostgreSQL data model, auditable task schema, human approval workflow, integration stubs, and a Phase 1 executive dashboard.
Current Phase
Phase 1 is implemented:
Executive dashboard with active workload, risk, meetings, follow-ups, and daily command report preview.
Manual task entry flow backed by typed validation.
Task list and task detail screens using the PharmDIQ task schema.
Daily report screen matching the requested 8:00 AM founder command report format.
Approval queue, integration connection page, settings page, and audit log page.
Prisma schema for users, companies, integrations, tasks, task updates, reports, approvals, source records, notification history, and audit logs.
Service-layer scaffolding for task extraction, deduplication, priority scoring, report generation, and approval guardrails.
Documentation for product requirements, architecture, security, credentials, integrations, database, deployment, and testing.
Technology Stack
Next.js App Router
TypeScript
Prisma ORM
PostgreSQL
Zod validation
OpenAI-compatible task extraction service boundary
Microsoft Graph, Zoom, and Twilio connector scaffolds
Local Setup
Use the bundled or system Node.js runtime, then install dependencies:
pnpm install
pnpm db:generate
Create local environment variables from the placeholder file:
cp .env.example .env.local
Add real values only in .env.local or your deployment secret manager. Never commit secrets.
Run the development server:
pnpm dev
Open http://localhost:3000.
Database
PharmDIQ is designed for PostgreSQL. Set DATABASE_URL in .env.local, then run:
pnpm db:migrate
The UI can render without a database by using demo data, but persistent task storage requires PostgreSQL.
Verification
pnpm typecheck
pnpm test
pnpm build
Security Posture
PharmDIQ is designed for least privilege OAuth access, encrypted token storage, audit logging, role based access control, and human approval before any external communication. Phase 1 includes the schema and service boundaries needed for those controls; live integrations are intentionally gated until credentials and tenant permissions are configured.
Documentation
[Product Requirements](docs/PRODUCT_REQUIREMENTS.md)
[Technical Architecture](docs/TECHNICAL_ARCHITECTURE.md)
[Security Model](docs/SECURITY_MODEL.md)
[API Key Setup](docs/API_KEY_SETUP.md)
[Microsoft Graph Setup](docs/MICROSOFT_GRAPH_SETUP.md)
[Zoom Setup](docs/ZOOM_SETUP.md)
[SMS Setup](docs/SMS_SETUP.md)
[Database Schema](docs/DATABASE_SCHEMA.md)
[Deployment Plan](docs/DEPLOYMENT_PLAN.md)
[Testing Plan](docs/TESTING_PLAN.md)
Roadmap
Phase 2: Microsoft Outlook email and calendar ingestion.
Phase 3: Teams meeting ingestion and action item extraction.
Phase 4: Zoom meeting and transcript ingestion.
Phase 5: SMS and call log ingestion.
Phase 6: AI extraction, deduplication, scoring, and progressive task memory.
Phase 7: Scheduled 8:00 AM daily report generation.
Phase 8: Approval workflow for draft external actions.
Phase 9: Audit hardening, encrypted tokens, monitoring, and production deployment.
Phase 10: Multi-company founder support.





















    To pick up a draggable item, press the space bar.
    While dragging, use the arrow keys to move the item.
    Press space again to drop the item in its new position, or press escape to cancel.
