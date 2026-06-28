import { ShieldAlert } from "lucide-react";
import type { ApprovalItem } from "@/lib/types";

export function ApprovalQueue({ approvals }: { approvals: ApprovalItem[] }) {
  return (
    <div className="approval-list">
      {approvals.map((approval) => (
        <article className="approval-item" key={approval.id}>
          <div className="approval-icon">
            <ShieldAlert size={18} aria-hidden="true" />
          </div>
          <div>
            <div className="approval-title-row">
              <h3>{approval.actionType}</h3>
              <span className="badge compliance">{approval.status}</span>
            </div>
            <p>{approval.draftSummary}</p>
            <dl>
              <div>
                <dt>Recipient</dt>
                <dd>{approval.recipient}</dd>
              </div>
              <div>
                <dt>Related task</dt>
                <dd>{approval.taskTitle ?? "Unlinked"}</dd>
              </div>
              <div>
                <dt>Risk note</dt>
                <dd>{approval.riskNote ?? "Standard approval required."}</dd>
              </div>
            </dl>
          </div>
        </article>
      ))}
    </div>
  );
}
