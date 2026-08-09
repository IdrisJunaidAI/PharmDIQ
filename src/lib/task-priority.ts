import type { TaskIntelligence, TaskPriority } from "@/lib/types";

const priorityBase: Record<TaskPriority, number> = {
  Critical: 100,
  High: 75,
  Medium: 45,
  Low: 20
};

const riskBonus: Record<TaskIntelligence["riskLevel"], number> = {
  None: 0,
  Low: 5,
  Moderate: 12,
  High: 22,
  Severe: 35
};

const complianceBonus: Record<TaskIntelligence["complianceSensitivity"], number> = {
  None: 0,
  Low: 5,
  Quality: 18,
  Regulatory: 24,
  Audit: 24,
  "Patient Safety": 35,
  "Data Integrity": 28,
  "Vendor Qualification": 20,
  "Controlled Document": 18,
  CAPA: 24,
  Complaint: 24,
  "Inspection Readiness": 32
};

export function scoreTask(task: Pick<TaskIntelligence, "priority" | "dueDate" | "riskLevel" | "complianceSensitivity" | "status">, now = new Date()) {
  let score = priorityBase[task.priority] + riskBonus[task.riskLevel] + complianceBonus[task.complianceSensitivity];

  if (task.dueDate) {
    const due = new Date(task.dueDate).getTime();
    const hoursUntilDue = (due - now.getTime()) / (1000 * 60 * 60);

    if (hoursUntilDue < 0) score += 40;
    else if (hoursUntilDue <= 24) score += 28;
    else if (hoursUntilDue <= 48) score += 16;
  }

  if (task.status === "Waiting on Founder") score += 18;
  if (task.status === "Blocked" || task.status === "Escalated") score += 20;
  if (task.status === "Completed" || task.status === "Archived") score = 0;

  return Math.min(score, 200);
}

export function sortTasksForExecutiveAction(tasks: TaskIntelligence[], now = new Date()) {
  return [...tasks].sort((a, b) => scoreTask(b, now) - scoreTask(a, now));
}
