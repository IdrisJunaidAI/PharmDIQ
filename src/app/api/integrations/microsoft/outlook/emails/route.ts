import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { authPlaceholder, requireFounderOrAdmin } from "@/lib/auth";
import {
  createOutlookEmailRetrievalServiceFromEnv,
  getOutlookEmailRetrievalMode,
  OUTLOOK_EMAIL_SOURCE_TYPE,
  toOutlookEmailRetrievalError,
  validateOutlookEmailRetrievalQuery
} from "@/lib/integrations/outlook-email-retrieval";

export const dynamic = "force-dynamic";

/** Handles safe read-only Outlook email preview retrieval for local and future live Microsoft Graph use. */
export async function GET(request: NextRequest) {
  const correlationId = request.headers.get("x-correlation-id") ?? randomUUID();
  const retrievalMode = getOutlookEmailRetrievalMode();
  const query = validateOutlookEmailRetrievalQuery(request.nextUrl.searchParams);

  if (!query.ok) {
    return NextResponse.json(
      {
        success: false,
        source: OUTLOOK_EMAIL_SOURCE_TYPE,
        error: {
          code: query.code,
          message: query.message,
          correlationId
        },
        metadata: {
          retrievalMode,
          correlationId
        }
      },
      {
        status: query.statusCode,
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  }

  try {
    requireFounderOrAdmin(authPlaceholder.role);
    const service = createOutlookEmailRetrievalServiceFromEnv();
    const result = await service.retrieveRecentEmails({
      userId: authPlaceholder.userId,
      providerAccountId: process.env.MICROSOFT_GRAPH_PROVIDER_ACCOUNT_ID,
      retrievalMode,
      limit: query.limit,
      pageSize: query.pageSize,
      correlationId
    });

    return NextResponse.json(
      {
        success: true,
        source: result.source,
        count: result.count,
        emails: result.emails,
        metadata: result.metadata
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    const safeError = toOutlookEmailRetrievalError(error, correlationId, retrievalMode);

    return NextResponse.json(
      {
        success: false,
        source: OUTLOOK_EMAIL_SOURCE_TYPE,
        error: safeError.toJSON(),
        metadata: {
          retrievalMode,
          correlationId
        }
      },
      {
        status: safeError.statusCode,
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  }
}
