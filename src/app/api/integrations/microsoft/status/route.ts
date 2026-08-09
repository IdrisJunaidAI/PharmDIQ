import { NextResponse } from "next/server";
import { getMicrosoftIntegrationStatus } from "@/lib/integrations/microsoft-status";

export async function GET() {
  return NextResponse.json({ integration: getMicrosoftIntegrationStatus() });
}
