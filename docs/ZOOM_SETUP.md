# Zoom Setup

## Purpose

Zoom ingestion will capture meeting metadata, attendee context, recordings, and transcripts for action item extraction.

## OAuth App

1. Create a Zoom OAuth app.
2. Configure redirect URI:
   - Local: `http://localhost:3000/api/auth/zoom/callback`
   - Production: `https://your-domain.com/api/auth/zoom/callback`
3. Add `ZOOM_CLIENT_ID` and `ZOOM_CLIENT_SECRET` to the environment.

## Suggested Scopes

- `meeting:read`
- `recording:read`

Avoid write scopes until approval workflows are live.

## Transcript Handling

Meeting transcripts may include sensitive business or healthcare information. The approved Phase 4 MVP normalizes and bounds transcript content before immutable Source Record persistence. The earlier raw-payload-retention proposal is preserved as historical context only and is not approved; any future raw transcript retention requires a separate privacy, retention, database, and migration decision.
