import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, Users } from "lucide-react";
import { ComplianceBadge, PriorityBadge, StatusBadge } from "@/components/Badges";
import { getTask } from "@/lib/task-repository";

function formatDate(value?: string) {
  if (!value) return "No due date";

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

export default async function TaskDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const task = await getTask(decodeURIComponent(id));

  if (!task) notFound();

  return (
    <div className="page-stack">
      <Link className="back-link" href="/tasks">
        <ArrowLeft size={17} aria-hidden="true" />
        Tasks
      </Link>

      <section className="detail-header">
        <div>
          <p className="eyebrow">{task.id}</p>
          <h2>{task.title}</h2>
          <p>{task.companyOrBusinessUnit}</p>
        </div>
        <div className="badge-row">
          <PriorityBadge priority={task.priority} />
          <StatusBadge status={task.status} />
          <ComplianceBadge sensitivity={task.complianceSensitivity} />
        </div>
      </section>

      <section className="detail-grid">
        <article className="panel">
          <div className="panel-header">
            <h3>Context</h3>
          </div>
          <p className="body-copy">{task.context}</p>
          <h3>Next Action</h3>
          <p className="body-copy">{task.nextAction}</p>
          <h3>Recommended Action</h3>
          <p className="body-copy">{task.recommendedAction}</p>
        </article>

        <aside className="panel detail-side">
          <div className="info-line">
            <CalendarClock size={17} aria-hidden="true" />
            <span>{formatDate(task.dueDate)}</span>
          </div>
          <div className="info-line">
            <Users size={17} aria-hidden="true" />
            <span>{task.stakeholders.length ? task.stakeholders.join(", ") : "No stakeholders listed"}</span>
          </div>
          <dl>
            <div>
              <dt>Source</dt>
              <dd>{task.source}</dd>
            </div>
            <div>
              <dt>Source reference</dt>
              <dd>{task.sourceReference ?? "None"}</dd>
            </div>
            <div>
              <dt>Owner</dt>
              <dd>{task.owner ?? "Unassigned"}</dd>
            </div>
            <div>
              <dt>Requestor</dt>
              <dd>{task.requestor ?? "Unknown"}</dd>
            </div>
            <div>
              <dt>Risk level</dt>
              <dd>{task.riskLevel}</dd>
            </div>
            <div>
              <dt>Business impact</dt>
              <dd>{task.businessImpact}</dd>
            </div>
          </dl>
        </aside>
      </section>

      <section className="panel">
        <div className="panel-header">
          <h3>Audit Trail</h3>
        </div>
        {task.auditTrail.length ? (
          <ul className="compact-list">
            {task.auditTrail.map((event) => (
              <li key={event.id}>
                <strong>{event.action.replaceAll("_", " ")}</strong>
                <span>{event.actorLabel}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="body-copy">No audit events attached to this task yet.</p>
        )}
      </section>
    </div>
  );
}
