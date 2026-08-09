import { NextResponse } from "next/server";
import { generateDailyReport } from "@/lib/report-generator";
import { listTasks } from "@/lib/task-repository";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");

  if (cronSecret && authorization !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const report = generateDailyReport(await listTasks());
  return NextResponse.json({
    report,
    scheduledFor: "8:00 AM",
    timezone: report.timezone,
    action: "daily_report_generated"
  });
}
