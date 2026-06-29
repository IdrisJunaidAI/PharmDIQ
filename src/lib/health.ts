import packageJson from "../../package.json";
import { validateMicrosoftOAuthEnv } from "@/lib/integrations/microsoft-graph";

export type ConfigurationStatus = "configured" | "missing" | "placeholder";
export type OverallHealthStatus = "healthy" | "degraded";

export interface HealthComponent {
  status: ConfigurationStatus;
  message: string;
}

export interface HealthSnapshot {
  appName: "PharmDIQ";
  appVersion: string;
  environment: string;
  timestamp: string;
  nodeVersion: string;
  microsoftGraph: HealthComponent;
  database: HealthComponent;
  openAI: HealthComponent;
  tokenStorage: HealthComponent;
  scheduler: HealthComponent;
  buildMetadata: {
    packageVersion: string;
    commit: ConfigurationStatus;
    branch: ConfigurationStatus;
  };
  overallHealth: OverallHealthStatus;
}

const placeholderPatterns = ["replace_with", "your_", "your-", "example", "user:password", "localhost:5432/pharmdiq"];

export function getConfigurationStatus(value: string | undefined): ConfigurationStatus {
  if (!value?.trim()) return "missing";

  const normalized = value.toLowerCase();
  return placeholderPatterns.some((pattern) => normalized.includes(pattern)) ? "placeholder" : "configured";
}

function component(status: ConfigurationStatus, message: string): HealthComponent {
  return { status, message };
}

function summarizeMicrosoftGraph(env: Record<string, string | undefined>): HealthComponent {
  const validation = validateMicrosoftOAuthEnv(env);
  const requiredStatuses = [
    env.MICROSOFT_CLIENT_ID,
    env.MICROSOFT_CLIENT_SECRET,
    env.MICROSOFT_TENANT_ID,
    env.MICROSOFT_REDIRECT_URI,
    env.MICROSOFT_SCOPES
  ].map(getConfigurationStatus);

  if (requiredStatuses.includes("placeholder")) {
    return component("placeholder", "Microsoft Graph uses placeholder configuration values.");
  }

  if (!validation.ok) {
    return component("missing", "Microsoft Graph read-only OAuth configuration is incomplete.");
  }

  return component("configured", "Microsoft Graph read-only OAuth configuration is present.");
}

function summarizeTokenStorage(env: Record<string, string | undefined>): HealthComponent {
  const databaseStatus = getConfigurationStatus(env.DATABASE_URL);
  const encryptionStatus = getConfigurationStatus(env.TOKEN_ENCRYPTION_KEY);

  if (databaseStatus === "missing" || encryptionStatus === "missing") {
    return component("missing", "Encrypted token storage prerequisites are incomplete.");
  }

  return component("placeholder", "Token storage strategy is documented; encrypted persistence is not implemented yet.");
}

export function getHealthSnapshot(
  env: Record<string, string | undefined> = process.env,
  now: Date = new Date()
): HealthSnapshot {
  const microsoftGraph = summarizeMicrosoftGraph(env);
  const database = component(
    getConfigurationStatus(env.DATABASE_URL),
    "Database connectivity is represented by configuration status only."
  );
  const openAI = component(getConfigurationStatus(env.OPENAI_API_KEY), "OpenAI configuration status only.");
  const tokenStorage = summarizeTokenStorage(env);
  const scheduler = component("placeholder", "Scheduler status is a placeholder until production cron is configured.");
  const buildMetadata = {
    packageVersion: packageJson.version,
    commit: getConfigurationStatus(env.VERCEL_GIT_COMMIT_SHA ?? env.GIT_COMMIT_SHA),
    branch: getConfigurationStatus(env.VERCEL_GIT_COMMIT_REF ?? env.GIT_BRANCH)
  };

  const statuses = [microsoftGraph, database, openAI, tokenStorage, scheduler];
  const overallHealth: OverallHealthStatus = statuses.every((item) => item.status === "configured")
    ? "healthy"
    : "degraded";

  return {
    appName: "PharmDIQ",
    appVersion: packageJson.version,
    environment: env.NODE_ENV ?? "development",
    timestamp: now.toISOString(),
    nodeVersion: process.version,
    microsoftGraph,
    database,
    openAI,
    tokenStorage,
    scheduler,
    buildMetadata,
    overallHealth
  };
}
