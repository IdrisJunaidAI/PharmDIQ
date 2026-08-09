import type { ComplianceSensitivity, TaskPriority, TaskStatus } from "@/lib/types";

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return <span className={`badge priority-${priority.toLowerCase()}`}>{priority}</span>;
}

export function StatusBadge({ status }: { status: TaskStatus }) {
  return <span className={`badge status-${status.toLowerCase().replaceAll(" ", "-")}`}>{status}</span>;
}

export function ComplianceBadge({ sensitivity }: { sensitivity: ComplianceSensitivity }) {
  const className = sensitivity === "None" ? "badge neutral" : "badge compliance";
  return <span className={className}>{sensitivity}</span>;
}
