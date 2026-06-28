import { ApprovalQueue } from "@/components/ApprovalQueue";
import { approvals } from "@/lib/sample-data";

export default function ApprovalsPage() {
  return (
    <div className="page-stack">
      <section className="page-heading">
        <p className="eyebrow">Human Approval Queue</p>
        <h2>Draft external actions</h2>
        <p>Email, SMS, calendar, and meeting responses remain blocked until explicitly approved.</p>
      </section>
      <section className="panel">
        <ApprovalQueue approvals={approvals} />
      </section>
    </div>
  );
}
