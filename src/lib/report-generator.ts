import { sortTasksForExecutiveAction } from "@/lib/task-priority";
import type { DailyReport, TaskIntelligence } from "@/lib/types";

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric"
  }).format(date);
}

function isWithinHours(task: TaskIntelligence, hours: number, now: Date) {
  if (!task.dueDate) return false;
  const due = new Date(task.dueDate).getTime();
  return due >= now.getTime() && due <= now.getTime() + hours * 60 * 60 * 1000;
}

function isOverdue(task: TaskIntelligence, now: Date) {
  return Boolean(task.dueDate && new Date(task.dueDate).getTime() < now.getTime() && task.status !== "Completed");
}

function line(task: TaskIntelligence) {
  const due = task.dueDate ? ` Due ${new Intl.DateTimeFormat("en-US", { dateStyle: "short", timeStyle: "short" }).format(new Date(task.dueDate))}.` : "";
  return `${task.id}: ${task.title} (${task.companyOrBusinessUnit}) - ${task.status}.${due} Next: ${task.nextAction}`;
}

export function generateDailyReport(tasks: TaskIntelligence[], preparedFor = "Founder", timezone = "America/Chicago", now = new Date()): DailyReport {
  const activeTasks = tasks.filter((task) => !["Completed", "Archived", "Deferred"].includes(task.status));
  const criticalTasks = activeTasks.filter((task) => task.priority === "Critical");
  const highPriorityTasks = activeTasks.filter((task) => task.priority === "High" && isWithinHours(task, 48, now));
  const overdueTasks = activeTasks.filter((task) => isOverdue(task, now) || task.status === "Overdue");
  const founderDecisions = activeTasks.filter((task) => task.status === "Waiting on Founder");
  const waitingOnOthers = activeTasks.filter((task) =>
    ["Waiting on Staff", "Waiting on Vendor", "Waiting on Investor", "Waiting on Client"].includes(task.status)
  );
  const complianceItems = activeTasks.filter((task) => task.complianceSensitivity !== "None" && task.complianceSensitivity !== "Low");
  const newTasks = tasks.filter((task) => new Date(task.createdDate).getTime() >= now.getTime() - 24 * 60 * 60 * 1000);
  const completed = tasks.filter((task) => task.status === "Completed");
  const actionPlan = sortTasksForExecutiveAction(activeTasks, now)
    .slice(0, 5)
    .map((task, index) => `${index + 1}. ${task.recommendedAction}`);

  return {
    title: "Daily Founder Task Command Report",
    date: formatDate(now),
    preparedFor,
    generatedAt: "8:00 AM",
    timezone,
    executiveSummary: `${activeTasks.length} active tasks require tracking today, including ${criticalTasks.length} critical item(s), ${overdueTasks.length} overdue item(s), and ${founderDecisions.length} founder decision(s). The highest risk areas are compliance-sensitive follow-ups, investor communication, and vendor timeline recovery.`,
    sections: [
      { title: "Critical Tasks Today", items: criticalTasks.map(line) },
      { title: "High Priority Tasks", items: highPriorityTasks.map(line) },
      { title: "New Tasks Captured Since Yesterday", items: newTasks.map(line) },
      { title: "Overdue Tasks", items: overdueTasks.map(line) },
      {
        title: "Meetings Today",
        items: activeTasks
          .filter((task) => task.source === "Outlook Calendar" || task.source === "Zoom" || task.source === "Microsoft Teams")
          .map((task) => `${task.title}: prepare ${task.nextAction.toLowerCase()}`)
      },
      { title: "Founder Decisions Required", items: founderDecisions.map(line) },
      {
        title: "Follow Ups Required",
        items: activeTasks
          .filter((task) => task.owner === "Founder" || task.status === "Waiting on Founder")
          .map((task) => `${task.requestor ?? "Stakeholder"} needs ${task.nextAction.toLowerCase()}`)
      },
      { title: "Waiting on Others", items: waitingOnOthers.map(line) },
      { title: "Compliance Sensitive Items", items: complianceItems.map(line) },
      { title: "Completed Since Last Report", items: completed.map(line) }
    ],
    recommendedActionPlan: actionPlan
  };
}
