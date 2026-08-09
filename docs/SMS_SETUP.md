# SMS and Call Log Setup

## Provider

Twilio is the canonical Phase 5 provider. The integration boundary remains provider-aware so a future provider substitution would require an explicit scope decision rather than an implicit implementation change.

## Environment Variables

- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`

Future production REST access should prefer the Twilio Account SID with an API Key and API Secret. Account SID/Auth Token remains supported only for the current repository scaffold or local-development guidance. Phase 5.0 does not implement or configure live credentials.

## Ingestion Scope

- SMS messages.
- Missed calls.
- Voicemail or call transcript references when available.
- Callback requirements.
- Urgent approvals.

## Guardrail

PharmDIQ may ingest SMS and call logs, but it must not send SMS responses without a human-approved approval record.

## Webhooks

Production SMS and call log webhooks must verify `X-Twilio-Signature` using the exact externally visible URL and the appropriate request representation through the official Twilio server-side validation helper. Signature authenticity is separate from PharmDIQ replay protection; Phase 5.3 defines a bounded replay guard, while durable replay storage requires separate database/security approval.
