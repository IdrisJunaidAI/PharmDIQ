import Link from "next/link";
import { AlertTriangle, CalendarClock, CheckCircle2, Clock3, ShieldAlert } from "lucide-react";
import { DailyReportView } from "@/components/DailyReportView";
import { MetricCard } from "@/components/MetricCard";
import { TaskEntryForm } from "@/components/TaskEntryForm";
import { TaskTable } from "@/components/TaskTable";
import { generateDailyReport } from "@/lib/report-generator";
import { listTasks } from "@/lib/task-repository";
import { sortTasksForExecutiveAction } from "@/lib/task-priority";

export default async function DashboardPage() {
  const tasks = await listTasks();
  const now = new Date();
  const activeTasks = tasks.filter((task) => !["Completed", "Archived", "Deferred"].includes(task.status));
  const criticalTasks = activeTasks.filter((task) => task.priority === "Critical");
  const overdueTasks = activeTasks.filter(
    (task) => task.status === "Overdue" || (task.dueDate && new Date(task.dueDate).getTime() < now.getTime())
  );
  const founderDecisions = activeTasks.filter((task) => task.status === "Waiting on Founder");
  const complianceItems = activeTasks.filter((task) => !["None", "Low"].includes(task.complianceSensitivity));
  const rankedTasks = sortTasksForExecutiveAction(activeTasks).slice(0, 5);
  const report = generateDailyReport(tasks);

  return (
    <div className="page-stack">
      <section className="metric-grid" aria-label="Executive task metrics">
        <MetricCard label="Active tasks" value={activeTasks.length} detail="Across companies" icon={Clock3} tone="ink" />
        <MetricCard label="Critical" value={criticalTasks.length} detail="Immediate review" icon={AlertTriangle} tone="red" />
        <MetricCard label="Overdue" value={overdueTasks.length} detail="Recovery needed" icon={CalendarClock} tone="amber" />
        <MetricCard label="Compliance" value={complianceItems.length} detail="Sensitive items" icon={ShieldAlert} tone="teal" />
      </section>

      <section className="dashboard-grid">
        <div className="panel priority-panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Ranked Workload</p>
              <h2>Today&apos;s executive priorities</h2>
            </div>
            <Link className="text-link" href="/tasks">
              All tasks
            </Link>
          </div>
          <TaskTable tasks={rankedTasks} />
        </div>

        <aside className="panel decision-panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Founder Decisions</p>
              <h2>{founderDecisions.length} waiting</h2>
            </div>
            <CheckCircle2 size={21} aria-hidden="true" />
          </div>
          <div className="decision-list">
            {founderDecisions.map((task) => (
              <Link href={`/tasks/${task.id}`} key={task.id}>
                <strong>{task.title}</strong>
                <span>{task.recommendedAction}</span>
              </Link>
            ))}
          </div>
        </aside>
      </section>

      <section className="dashboard-grid lower">
        <TaskEntryForm />
        <DailyReportView report={report} />
      </section>
    </div>
  );
}
