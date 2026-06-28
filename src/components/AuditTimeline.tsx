import { History } from "lucide-react";
import type { AuditEvent } from "@/lib/types";

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(value));
}

export function AuditTimeline({ events }: { events: AuditEvent[] }) {
  return (
    <div className="timeline">
      {events.map((event) => (
        <article className="timeline-item" key={event.id}>
          <span className="timeline-icon">
            <History size={15} aria-hidden="true" />
          </span>
          <div>
            <div className="timeline-heading">
              <h3>{event.action.replaceAll("_", " ")}</h3>
              <time>{formatTimestamp(event.createdAt)}</time>
            </div>
            <p>
              {event.actorLabel} updated {event.entityType}
              {event.entityId ? ` ${event.entityId}` : ""}.
            </p>
          </div>
        </article>
      ))}
    </div>
  );
}
