import { getPrisma } from "@/lib/db";
import { auditEvents, tasks } from "@/lib/sample-data";
import type { TaskDraft, TaskIntelligence } from "@/lib/types";
import type { ManualTaskInput } from "@/lib/validation";

const priorityToPrisma = {
  Critical: "CRITICAL",
  High: "HIGH",
  Medium: "MEDIUM",
  Low: "LOW"
} as const;

const statusToPrisma = {
  New: "NEW",
  "In Progress": "IN_PROGRESS",
  "Waiting on Founder": "WAITING_ON_FOUNDER",
  "Waiting on Staff": "WAITING_ON_STAFF",
  "Waiting on Vendor": "WAITING_ON_VENDOR",
  "Waiting on Investor": "WAITING_ON_INVESTOR",
  "Waiting on Client": "WAITING_ON_CLIENT",
  Scheduled: "SCHEDULED",
  Overdue: "OVERDUE",
  Completed: "COMPLETED",
  Deferred: "DEFERRED",
  Blocked: "BLOCKED",
  Escalated: "ESCALATED",
  Archived: "ARCHIVED"
} as const;

const sourceToPrisma = {
  "Outlook Email": "OUTLOOK_EMAIL",
  "Outlook Calendar": "OUTLOOK_CALENDAR",
  "Microsoft Teams": "MICROSOFT_TEAMS",
  Zoom: "ZOOM",
  SMS: "SMS",
  "Call Log": "CALL_LOG",
  Manual: "MANUAL",
  "Meeting Transcript": "MEETING_TRANSCRIPT",
  "Meeting Notes": "MEETING_NOTES",
  "Uploaded Document": "UPLOADED_DOCUMENT",
  Dashboard: "DASHBOARD"
} as const;

const riskToPrisma = {
  None: "NONE",
  Low: "LOW",
  Moderate: "MODERATE",
  High: "HIGH",
  Severe: "SEVERE"
} as const;

const impactToPrisma = {
  Informational: "INFORMATIONAL",
  "Team Productivity": "TEAM_PRODUCTIVITY",
  "Customer Relationship": "CUSTOMER_RELATIONSHIP",
  "Compliance Exposure": "COMPLIANCE_EXPOSURE",
  "Financial Exposure": "FINANCIAL_EXPOSURE",
  "Strategic Outcome": "STRATEGIC_OUTCOME",
  "Operational Continuity": "OPERATIONAL_CONTINUITY"
} as const;

const complianceToPrisma = {
  None: "NONE",
  Low: "LOW",
  Quality: "QUALITY",
  Regulatory: "REGULATORY",
  Audit: "AUDIT",
  "Patient Safety": "PATIENT_SAFETY",
  "Data Integrity": "DATA_INTEGRITY",
  "Vendor Qualification": "VENDOR_QUALIFICATION",
  "Controlled Document": "CONTROLLED_DOCUMENT",
  CAPA: "CAPA",
  Complaint: "COMPLAINT",
  "Inspection Readiness": "INSPECTION_READINESS"
} as const;

export async function listTasks() {
  const prisma = getPrisma();

  if (!prisma) {
    return tasks;
  }

  const rows = await prisma.task.findMany({
    orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    include: { auditLogs: true }
  });

  return rows.map((row) => ({
    id: row.taskCode,
    title: row.title,
    companyOrBusinessUnit: row.companyName,
    source: row.source.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()) as TaskIntelligence["source"],
    sourceReference: row.sourceReference ?? undefined,
    owner: row.ownerName ?? undefined,
    requestor: row.requestor ?? undefined,
    stakeholders: Array.isArray(row.stakeholders) ? (row.stakeholders as string[]) : [],
    priority: row.priority.charAt(0) + row.priority.slice(1).toLowerCase() as TaskIntelligence["priority"],
    dueDate: row.dueDate?.toISOString(),
    status: row.status
      .replaceAll("_", " ")
      .toLowerCase()
      .replace(/\b\w/g, (letter) => letter.toUpperCase()) as TaskIntelligence["status"],
    context: row.context,
    nextAction: row.nextAction,
    dependencies: Array.isArray(row.dependencies) ? (row.dependencies as string[]) : [],
    riskLevel: row.riskLevel.charAt(0) + row.riskLevel.slice(1).toLowerCase() as TaskIntelligence["riskLevel"],
    businessImpact: row.businessImpact
      .replaceAll("_", " ")
      .toLowerCase()
      .replace(/\b\w/g, (letter) => letter.toUpperCase()) as TaskIntelligence["businessImpact"],
    complianceSensitivity: row.complianceSensitivity
      .replaceAll("_", " ")
      .toLowerCase()
      .replace(/\b\w/g, (letter) => letter.toUpperCase()) as TaskIntelligence["complianceSensitivity"],
    recommendedAction: row.recommendedAction,
    lastUpdated: row.lastUpdatedAt.toISOString(),
    createdDate: row.createdAt.toISOString(),
    auditTrail: row.auditLogs.map((event) => ({
      id: event.id,
      actorLabel: event.actorLabel,
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId ?? undefined,
      taskId: event.taskId ?? undefined,
      createdAt: event.createdAt.toISOString(),
      metadata: typeof event.metadata === "object" && event.metadata !== null ? (event.metadata as Record<string, unknown>) : undefined
    }))
  }));
}

export async function getTask(id: string) {
  const allTasks = await listTasks();
  return allTasks.find((task) => task.id === id) ?? null;
}

function createDemoTask(input: TaskDraft): TaskIntelligence {
  const timestamp = new Date().toISOString();
  const id = `PHARMDIQ-${Math.floor(Math.random() * 9000) + 1000}`;

  return {
    id,
    title: input.title,
    companyOrBusinessUnit: input.companyOrBusinessUnit,
    source: input.source,
    sourceReference: input.sourceReference,
    owner: input.owner,
    requestor: input.requestor,
    stakeholders: input.stakeholders ?? [],
    priority: input.priority ?? "Medium",
    dueDate: input.dueDate,
    status: input.status ?? "New",
    context: input.context,
    nextAction: input.nextAction,
    dependencies: input.dependencies ?? [],
    riskLevel: input.riskLevel ?? "Low",
    businessImpact: input.businessImpact ?? "Team Productivity",
    complianceSensitivity: input.complianceSensitivity ?? "None",
    recommendedAction: input.recommendedAction,
    lastUpdated: timestamp,
    createdDate: timestamp,
    auditTrail: [
      {
        id: `audit-${id}`,
        actorLabel: "Dashboard",
        action: "created_manual_task",
        entityType: "Task",
        entityId: id,
        taskId: id,
        createdAt: timestamp
      }
    ]
  };
}

export async function createManualTask(input: ManualTaskInput) {
  const prisma = getPrisma();

  if (!prisma) {
    return createDemoTask(input);
  }

  const taskCode = `PHARMDIQ-${Date.now().toString().slice(-7)}`;
  const row = await prisma.task.create({
    data: {
      taskCode,
      title: input.title,
      companyName: input.companyOrBusinessUnit,
      source: sourceToPrisma[input.source] as never,
      sourceReference: input.sourceReference,
      ownerName: input.owner,
      requestor: input.requestor,
      stakeholders: input.stakeholders,
      priority: priorityToPrisma[input.priority] as never,
      dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
      status: statusToPrisma[input.status] as never,
      context: input.context,
      nextAction: input.nextAction,
      dependencies: input.dependencies,
      riskLevel: riskToPrisma[input.riskLevel] as never,
      businessImpact: impactToPrisma[input.businessImpact] as never,
      complianceSensitivity: complianceToPrisma[input.complianceSensitivity] as never,
      recommendedAction: input.recommendedAction,
      auditLogs: {
        create: {
          actorLabel: "Dashboard",
          action: "created_manual_task",
          entityType: "Task",
          entityId: taskCode,
          metadata: { source: "Manual" }
        }
      }
    },
    include: { auditLogs: true }
  });

  return {
    ...createDemoTask(input),
    id: row.taskCode,
    lastUpdated: row.lastUpdatedAt.toISOString(),
    createdDate: row.createdAt.toISOString(),
    auditTrail: row.auditLogs.map((event) => ({
      id: event.id,
      actorLabel: event.actorLabel,
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId ?? undefined,
      taskId: event.taskId ?? undefined,
      createdAt: event.createdAt.toISOString()
    }))
  };
}

export async function listAuditEvents() {
  const prisma = getPrisma();

  if (!prisma) {
    return auditEvents;
  }

  const rows = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  return rows.map((event) => ({
    id: event.id,
    actorLabel: event.actorLabel,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId ?? undefined,
    taskId: event.taskId ?? undefined,
    createdAt: event.createdAt.toISOString(),
    metadata: typeof event.metadata === "object" && event.metadata !== null ? (event.metadata as Record<string, unknown>) : undefined
  }));
}
