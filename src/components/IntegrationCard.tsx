import { CheckCircle2, CircleAlert, PlugZap } from "lucide-react";
import type { IntegrationCapabilityStatus, IntegrationDescriptor } from "@/lib/types";

const capabilityStatusLabels: Record<IntegrationCapabilityStatus, string> = {
  implemented: "Implemented",
  mock_ready: "Mock Ready",
  scope_required: "Scope Required",
  tenant_policy_required: "Tenant Policy Required",
  download_security_ready: "Download Security Ready",
  migration_dependency: "Migration Dependency",
  provider_unvalidated: "Provider Unvalidated",
  production_blocked: "Production Blocked"
};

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
      {integration.capabilities?.length ? (
        <div className="integration-capabilities">
          <strong>Capabilities</strong>
          {integration.capabilities.map((capability) => (
            <div className="integration-capability" key={capability.name}>
              <span>{capability.name}</span>
              <span className="badge status-scheduled">{capabilityStatusLabels[capability.status]}</span>
              <small>{capability.detail}</small>
            </div>
          ))}
        </div>
      ) : null}
      {integration.permissionNote ? <div className="integration-note"><strong>Permissions</strong><span>{integration.permissionNote}</span></div> : null}
      {integration.liveValidationNote ? <div className="integration-note"><strong>Live validation</strong><span>{integration.liveValidationNote}</span></div> : null}
      {integration.writeAccess === false ? <div className="integration-note"><strong>External writes</strong><span>None. This integration is read-only.</span></div> : null}
    </article>
  );
}
