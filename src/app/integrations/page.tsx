import { IntegrationCard } from "@/components/IntegrationCard";
import { integrations } from "@/lib/sample-data";

export default function IntegrationsPage() {
  return (
    <div className="page-stack">
      <section className="page-heading">
        <p className="eyebrow">Connection Layer</p>
        <h2>Integrations</h2>
        <p>Each source is isolated behind least-privilege OAuth or read-only ingestion credentials.</p>
      </section>
      <section className="integration-grid">
        {integrations.map((integration) => (
          <IntegrationCard integration={integration} key={integration.id} />
        ))}
      </section>
    </div>
  );
}
