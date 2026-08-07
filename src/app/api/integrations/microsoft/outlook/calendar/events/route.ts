import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createSafeLogger } from "@/domains/observability";
import { authPlaceholder, requireFounderOrAdmin } from "@/lib/auth";
import {
  createOutlookCalendarRetrievalServiceFromEnv,
  getOutlookCalendarRetrievalMode,
  OUTLOOK_CALENDAR_SOURCE_TYPE,
  toOutlookCalendarRetrievalError,
  validateOutlookCalendarRetrievalQuery
} from "@/lib/integrations/outlook-calendar-retrieval";
import { createCalendarSourceRecordPersistenceService } from "@/lib/source-records/calendar-source-record-service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const correlationId = request.headers.get("x-correlation-id") ?? randomUUID();
  const retrievalMode = getOutlookCalendarRetrievalMode();
  const query = validateOutlookCalendarRetrievalQuery(request.nextUrl.searchParams);

  if (!query.ok) {
    return NextResponse.json(
      {
        success: false,
        source: OUTLOOK_CALENDAR_SOURCE_TYPE,
        error: { code: query.code, message: query.message, correlationId },
        metadata: { retrievalMode, correlationId, readOnly: true }
      },
      { status: query.statusCode, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    requireFounderOrAdmin(authPlaceholder.role);
    const logger = createSafeLogger();
    const service = createOutlookCalendarRetrievalServiceFromEnv(process.env, logger, correlationId);
    const result = await service.retrieveCalendarEvents({
      userId: authPlaceholder.userId,
      providerAccountId: process.env.MICROSOFT_GRAPH_PROVIDER_ACCOUNT_ID,
      retrievalMode,
      start: query.start,
      end: query.end,
      calendarId: query.calendarId,
      limit: query.limit,
      pageSize: query.pageSize,
      correlationId
    });
    const persistence = query.persist
      ? await createCalendarSourceRecordPersistenceService().persistCalendarRetrieval({
          userId: authPlaceholder.userId,
          retrieval: result,
          correlationId
        })
      : { status: "not_requested" as const, attempted: 0, stored: 0, duplicates: 0, skipped: 0, errors: 0 };

    return NextResponse.json(
      {
        success: true,
        source: result.source,
        count: result.count,
        events: result.events,
        persistence,
        metadata: result.metadata
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const safeError = toOutlookCalendarRetrievalError(error, correlationId, retrievalMode);
    return NextResponse.json(
      {
        success: false,
        source: OUTLOOK_CALENDAR_SOURCE_TYPE,
        error: safeError.toJSON(),
        metadata: { retrievalMode, correlationId, readOnly: true }
      },
      { status: safeError.statusCode, headers: { "Cache-Control": "no-store" } }
    );
  }
}
