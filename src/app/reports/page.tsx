import { DailyReportView } from "@/components/DailyReportView";
import { generateDailyReport } from "@/lib/report-generator";
import { listTasks } from "@/lib/task-repository";

export default async function ReportsPage() {
  const report = generateDailyReport(await listTasks());

  return (
    <div className="page-stack">
      <section className="page-heading">
        <p className="eyebrow">Scheduled Report</p>
        <h2>8:00 AM command report</h2>
        <p>Generated locally for the founder timezone with active priorities, risks, decisions, and follow-ups.</p>
      </section>
      <DailyReportView report={report} />
    </div>
  );
}
