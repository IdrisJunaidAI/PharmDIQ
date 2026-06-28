import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ComplianceBadge, PriorityBadge, StatusBadge } from "@/components/Badges";
import type { TaskIntelligence } from "@/lib/types";

function formatDueDate(value?: string) {
  if (!value) return "No due date";

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(value));
}

export function TaskTable({ tasks }: { tasks: TaskIntelligence[] }) {
  return (
    <div className="table-wrap">
      <table className="task-table">
        <thead>
          <tr>
            <th>Task</th>
            <th>Company</th>
            <th>Priority</th>
            <th>Status</th>
            <th>Compliance</th>
            <th>Due</th>
            <th aria-label="Open task" />
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={task.id}>
              <td>
                <strong>{task.title}</strong>
                <span>{task.id}</span>
              </td>
              <td>{task.companyOrBusinessUnit}</td>
              <td>
                <PriorityBadge priority={task.priority} />
              </td>
              <td>
                <StatusBadge status={task.status} />
              </td>
              <td>
                <ComplianceBadge sensitivity={task.complianceSensitivity} />
              </td>
              <td>{formatDueDate(task.dueDate)}</td>
              <td>
                <Link className="icon-link" href={`/tasks/${task.id}`} aria-label={`Open ${task.id}`}>
                  <ArrowUpRight size={17} aria-hidden="true" />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
