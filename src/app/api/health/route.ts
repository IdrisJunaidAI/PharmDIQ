import { NextResponse } from "next/server";
import { getHealthSnapshot } from "@/lib/health";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getHealthSnapshot(), {
    headers: {
      "Cache-Control": "no-store"
    }
  });
}
