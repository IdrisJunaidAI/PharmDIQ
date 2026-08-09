export const taskPriorities = ["Critical", "High", "Medium", "Low"] as const;
export const taskStatuses = [
  "New",
  "In Progress",
  "Waiting on Founder",
  "Waiting on Staff",
  "Waiting on Vendor",
  "Waiting on Investor",
  "Waiting on Client",
  "Scheduled",
  "Overdue",
  "Completed",
  "Deferred",
  "Blocked",
  "Escalated",
  "Archived"
] as const;

export const taskSources = [
  "Outlook Email",
  "Outlook Calendar",
  "Microsoft Teams",
  "Zoom",
  "SMS",
  "Call Log",
  "Manual",
  "Meeting Transcript",
  "Meeting Notes",
  "Uploaded Document",
  "Dashboard"
] as const;

export const riskLevels = ["None", "Low", "Moderate", "High", "Severe"] as const;

export const complianceSensitivities = [
  "None",
  "Low",
  "Quality",
  "Regulatory",
  "Audit",
  "Patient Safety",
  "Data Integrity",
  "Vendor Qualification",
  "Controlled Document",
  "CAPA",
  "Complaint",
  "Inspection Readiness"
] as const;

export const businessImpacts = [
  "Informational",
  "Team Productivity",
  "Customer Relationship",
  "Compliance Exposure",
  "Financial Exposure",
  "Strategic Outcome",
  "Operational Continuity"
] as const;

export type TaskPriority = (typeof taskPriorities)[number];
export type TaskStatus = (typeof taskStatuses)[number];
export type TaskSource = (typeof taskSources)[number];
export type RiskLevel = (typeof riskLevels)[number];
export type ComplianceSensitivity = (typeof complianceSensitivities)[number];
export type BusinessImpact = (typeof businessImpacts)[number];

export interface AuditEvent {
  id: string;
  actorLabel: string;
  action: string;
  entityType: string;
  entityId?: string;
  taskId?: string;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export interface TaskIntelligence {
  id: string;
  title: string;
  companyOrBusinessUnit: string;
  source: TaskSource;
  sourceReference?: string;
  owner?: string;
  requestor?: string;
  stakeholders: string[];
  priority: TaskPriority;
  dueDate?: string;
  status: TaskStatus;
  context: string;
  nextAction: string;
  dependencies: string[];
  riskLevel: RiskLevel;
  businessImpact: BusinessImpact;
  complianceSensitivity: ComplianceSensitivity;
  recommendedAction: string;
  lastUpdated: string;
  createdDate: string;
  auditTrail: AuditEvent[];
}

export interface TaskDraft {
  title: string;
  companyOrBusinessUnit: string;
  source: TaskSource;
  sourceReference?: string;
  owner?: string;
  requestor?: string;
  stakeholders?: string[];
  priority?: TaskPriority;
  dueDate?: string;
  status?: TaskStatus;
  context: string;
  nextAction: string;
  dependencies?: string[];
  riskLevel?: RiskLevel;
  businessImpact?: BusinessImpact;
  complianceSensitivity?: ComplianceSensitivity;
  recommendedAction: string;
}

export interface ReportSection {
  title: string;
  items: string[];
}

export interface DailyReport {
  title: "Daily Founder Task Command Report";
  date: string;
  preparedFor: string;
  generatedAt: string;
  timezone: string;
  executiveSummary: string;
  sections: ReportSection[];
  recommendedActionPlan: string[];
}

export interface ApprovalItem {
  id: string;
  taskId?: string;
  taskTitle?: string;
  actionType: "Email Reply" | "SMS Reply" | "Calendar Update" | "Meeting Response" | "Reminder" | "Delegation Message";
  status: "Draft" | "Pending" | "Approved" | "Rejected" | "Sent" | "Cancelled";
  recipient: string;
  draftSummary: string;
  riskNote?: string;
  createdAt: string;
}

export interface IntegrationDescriptor {
  id: string;
  provider: "Microsoft Outlook" | "Microsoft Teams" | "Zoom" | "Twilio" | "Manual Entry" | "Uploaded Documents";
  status: "Not Connected" | "Connected" | "Needs Reauth" | "Disabled" | "Error";
  purpose: string;
  requiredSecrets: string[];
  leastPrivilegeScopes: string[];
  nextStep: string;
  capabilities?: IntegrationCapability[];
  permissionNote?: string;
  liveValidationNote?: string;
  writeAccess?: boolean;
}

export type IntegrationCapabilityStatus =
  | "implemented"
  | "mock_ready"
  | "scope_required"
  | "tenant_policy_required"
  | "download_security_ready"
  | "migration_dependency"
  | "provider_unvalidated"
  | "production_blocked";

export interface IntegrationCapability {
  name: string;
  status: IntegrationCapabilityStatus;
  detail: string;
}
