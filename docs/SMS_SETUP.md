# SMS and Call Log Setup

## Provider

Phase 5 is designed around Twilio, though the integration boundary can support another provider.

## Environment Variables

- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`

## Ingestion Scope

- SMS messages.
- Missed calls.
- Voicemail or call transcript references when available.
- Callback requirements.
- Urgent approvals.

## Guardrail

PharmDIQ may ingest SMS and call logs, but it must not send SMS responses without a human-approved approval record.

## Webhooks

Production SMS and call log webhooks must verify provider signatures before accepting payloads.
