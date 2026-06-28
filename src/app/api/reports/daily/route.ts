import { NextResponse } from "next/server";
import { generateDailyReport } from "@/lib/report-generator";
import { listTasks } from "@/lib/task-repository";

export async function GET() {
  const report = generateDailyReport(await listTasks());
  return NextResponse.json({ report });
}

export async function POST() {
  const report = generateDailyReport(await listTasks());
  return NextResponse.json({ report, action: "generated_daily_report" }, { status: 201 });
}
