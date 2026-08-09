import { AuditTimeline } from "@/components/AuditTimeline";
import { listAuditEvents } from "@/lib/task-repository";

export default async function AuditPage() {
  const events = await listAuditEvents();

  return (
    <div className="page-stack">
      <section className="page-heading">
        <p className="eyebrow">Evidence Log</p>
        <h2>Audit log</h2>
        <p>Creation, update, report, approval, and external action events are retained for review.</p>
      </section>
      <section className="panel">
        <AuditTimeline events={events} />
      </section>
    </div>
  );
}
