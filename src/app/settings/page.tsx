import { LockKeyhole, ShieldCheck } from "lucide-react";
import { redactSecret } from "@/lib/security";

const environmentKeys = [
  "OPENAI_API_KEY",
  "MICROSOFT_CLIENT_ID",
  "MICROSOFT_CLIENT_SECRET",
  "MICROSOFT_TENANT_ID",
  "ZOOM_CLIENT_ID",
  "ZOOM_CLIENT_SECRET",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "DATABASE_URL",
  "NEXTAUTH_SECRET",
  "APP_BASE_URL",
  "CRON_SECRET",
  "TOKEN_ENCRYPTION_KEY"
];

export default function SettingsPage() {
  return (
    <div className="page-stack">
      <section className="page-heading">
        <p className="eyebrow">Controls</p>
        <h2>Settings</h2>
        <p>Runtime configuration, security gates, and integration readiness.</p>
      </section>

      <section className="settings-grid">
        <article className="panel">
          <div className="panel-header">
            <h3>Environment</h3>
            <LockKeyhole size={19} aria-hidden="true" />
          </div>
          <dl className="settings-list">
            {environmentKeys.map((key) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{redactSecret(process.env[key])}</dd>
              </div>
            ))}
          </dl>
        </article>

        <article className="panel">
          <div className="panel-header">
            <h3>Guardrails</h3>
            <ShieldCheck size={20} aria-hidden="true" />
          </div>
          <ul className="compact-list">
            <li>
              <strong>External communication</strong>
              <span>Requires explicit human approval.</span>
            </li>
            <li>
              <strong>Credentials</strong>
              <span>Loaded from environment variables only.</span>
            </li>
            <li>
              <strong>Auditability</strong>
              <span>Task, report, approval, and notification events are modeled.</span>
            </li>
            <li>
              <strong>Compliance preparation</strong>
              <span>Patient safety, quality, audit, CAPA, and inspection readiness are first-class task fields.</span>
            </li>
          </ul>
        </article>
      </section>
    </div>
  );
}
