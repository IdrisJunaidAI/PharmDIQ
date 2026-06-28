import { CheckCircle2, CircleAlert, PlugZap } from "lucide-react";
import type { IntegrationDescriptor } from "@/lib/types";

export function IntegrationCard({ integration }: { integration: IntegrationDescriptor }) {
  const connected = integration.status === "Connected";
  const Icon = connected ? CheckCircle2 : CircleAlert;

  return (
    <article className="integration-card">
      <div className="integration-heading">
        <span className="integration-icon">
          <PlugZap size={17} aria-hidden="true" />
        </span>
        <div>
          <h3>{integration.provider}</h3>
          <span className={connected ? "badge status-completed" : "badge status-new"}>{integration.status}</span>
        </div>
        <Icon size={18} aria-hidden="true" />
      </div>
      <p>{integration.purpose}</p>
      <div className="integration-meta">
        <strong>Secrets</strong>
        <span>{integration.requiredSecrets.length ? integration.requiredSecrets.join(", ") : "None"}</span>
      </div>
      <div className="integration-meta">
        <strong>Scopes</strong>
        <span>{integration.leastPrivilegeScopes.join(", ")}</span>
      </div>
      <div className="next-step">{integration.nextStep}</div>
    </article>
  );
}
