import type { ApprovalItem, AuditEvent, IntegrationDescriptor, TaskIntelligence } from "@/lib/types";

const now = new Date();

function isoInHours(hours: number) {
  return new Date(now.getTime() + hours * 60 * 60 * 1000).toISOString();
}

function isoAtToday(hour: number, minute = 0) {
  const date = new Date(now);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

export const auditEvents: AuditEvent[] = [
  {
    id: "audit-1001",
    actorLabel: "PharmDIQ ingestion service",
    action: "created_task_from_source",
    entityType: "Task",
    entityId: "PHARMDIQ-1001",
    taskId: "PHARMDIQ-1001",
    createdAt: isoInHours(-18),
    metadata: { source: "Outlook Email", confidence: 0.92 }
  },
  {
    id: "audit-1002",
    actorLabel: "Founder",
    action: "updated_priority",
    entityType: "Task",
    entityId: "PHARMDIQ-1002",
    taskId: "PHARMDIQ-1002",
    createdAt: isoInHours(-8),
    metadata: { from: "High", to: "Critical" }
  },
  {
    id: "audit-1003",
    actorLabel: "PharmDIQ report generator",
    action: "generated_daily_report",
    entityType: "Report",
    entityId: "report-today",
    createdAt: isoAtToday(8),
    metadata: { activeTasks: 7, criticalTasks: 3, overdueTasks: 1 }
  },
  {
    id: "audit-1004",
    actorLabel: "Executive assistant",
    action: "created_manual_task",
    entityType: "Task",
    entityId: "PHARMDIQ-1005",
    taskId: "PHARMDIQ-1005",
    createdAt: isoInHours(-2),
    metadata: { channel: "Dashboard" }
  }
];

export const tasks: TaskIntelligence[] = [
  {
    id: "PHARMDIQ-1001",
    title: "Approve deviation response package before QA review",
    companyOrBusinessUnit: "PharmDIQ Quality Operations",
    source: "Outlook Email",
    sourceReference: "MSG-A1D9-QA",
    owner: "Founder",
    requestor: "VP Quality",
    stakeholders: ["QA", "Regulatory", "Manufacturing"],
    priority: "Critical",
    dueDate: isoInHours(5),
    status: "Waiting on Founder",
    context:
      "QA requested founder approval on the deviation response package before the afternoon readiness review. The thread references inspection readiness and controlled documentation.",
    nextAction: "Review the response package and either approve or request edits before the QA review.",
    dependencies: ["Final QA attachment", "Regulatory wording check"],
    riskLevel: "Severe",
    businessImpact: "Compliance Exposure",
    complianceSensitivity: "Inspection Readiness",
    recommendedAction: "Approve after confirming regulatory wording; escalate any missing evidence to QA immediately.",
    lastUpdated: isoInHours(-1),
    createdDate: isoInHours(-18),
    auditTrail: [auditEvents[0]]
  },
  {
    id: "PHARMDIQ-1002",
    title: "Prepare investor update before financing call",
    companyOrBusinessUnit: "Healthcare Ventures",
    source: "Outlook Calendar",
    sourceReference: "CAL-INV-442",
    owner: "Founder",
    requestor: "Investor Relations",
    stakeholders: ["CFO", "Lead Investor", "Strategy"],
    priority: "Critical",
    dueDate: isoInHours(3),
    status: "In Progress",
    context:
      "Investor call is scheduled for today. CFO needs final talking points on operating milestones, cash runway, and partnership pipeline.",
    nextAction: "Send final position on cash runway narrative to CFO for the deck update.",
    dependencies: ["CFO financial snapshot", "Pipeline status table"],
    riskLevel: "High",
    businessImpact: "Financial Exposure",
    complianceSensitivity: "None",
    recommendedAction: "Block 20 minutes before the call to approve the final investor narrative.",
    lastUpdated: isoInHours(-2),
    createdDate: isoInHours(-24),
    auditTrail: [auditEvents[1]]
  },
  {
    id: "PHARMDIQ-1003",
    title: "Resolve vendor onboarding delay for stability testing",
    companyOrBusinessUnit: "Biotech Operations",
    source: "Microsoft Teams",
    sourceReference: "TEAM-MTG-807",
    owner: "Operations Lead",
    requestor: "Program Manager",
    stakeholders: ["Vendor Management", "QA", "Lab Operations"],
    priority: "High",
    dueDate: isoInHours(26),
    status: "Waiting on Vendor",
    context:
      "Teams meeting surfaced a vendor qualification delay that may affect stability testing start dates. Vendor owes revised documentation and an updated start date.",
    nextAction: "Ask vendor lead for revised qualification timeline and confirm whether QA needs a stopgap review.",
    dependencies: ["Vendor quality agreement", "Updated start date"],
    riskLevel: "High",
    businessImpact: "Operational Continuity",
    complianceSensitivity: "Vendor Qualification",
    recommendedAction: "Delegate vendor follow-up to Operations Lead and require written recovery plan by tomorrow.",
    lastUpdated: isoInHours(-4),
    createdDate: isoInHours(-10),
    auditTrail: []
  },
  {
    id: "PHARMDIQ-1004",
    title: "Call back clinical partner about patient safety escalation",
    companyOrBusinessUnit: "Clinical Coordination",
    source: "Call Log",
    sourceReference: "CALL-MISSED-631",
    owner: "Founder",
    requestor: "Clinical Partner",
    stakeholders: ["Clinical Operations", "Medical Affairs"],
    priority: "Critical",
    dueDate: isoInHours(-2),
    status: "Overdue",
    context:
      "Missed call and voicemail indicate a patient safety escalation that needs executive awareness and documented follow-up.",
    nextAction: "Return call, capture decision, and route any complaint or safety item to the correct owner.",
    dependencies: ["Voicemail transcript", "Clinical contact availability"],
    riskLevel: "Severe",
    businessImpact: "Strategic Outcome",
    complianceSensitivity: "Patient Safety",
    recommendedAction: "Call immediately, then create a documented follow-up task for Medical Affairs or Quality.",
    lastUpdated: isoInHours(-1),
    createdDate: isoInHours(-7),
    auditTrail: []
  },
  {
    id: "PHARMDIQ-1005",
    title: "Decide whether to renew logistics vendor contract",
    companyOrBusinessUnit: "Supply Chain",
    source: "Manual",
    sourceReference: "MANUAL-EA-219",
    owner: "Founder",
    requestor: "Executive Assistant",
    stakeholders: ["Supply Chain", "Finance", "Legal"],
    priority: "High",
    dueDate: isoInHours(36),
    status: "Waiting on Founder",
    context:
      "Vendor renewal deadline is approaching. Finance flagged a price increase and Legal requested confirmation before sending revised terms.",
    nextAction: "Review vendor scorecard and approve renewal, renegotiation, or replacement search.",
    dependencies: ["Vendor scorecard", "Legal redline", "Finance impact estimate"],
    riskLevel: "Moderate",
    businessImpact: "Financial Exposure",
    complianceSensitivity: "Low",
    recommendedAction: "Request a two-option recommendation from Supply Chain before approving.",
    lastUpdated: isoInHours(-2),
    createdDate: isoInHours(-2),
    auditTrail: [auditEvents[3]]
  },
  {
    id: "PHARMDIQ-1006",
    title: "Review tomorrow's board prep packet",
    companyOrBusinessUnit: "Founder Office",
    source: "Outlook Calendar",
    sourceReference: "CAL-BOARD-118",
    owner: "Founder",
    requestor: "Board Coordinator",
    stakeholders: ["Board", "CFO", "Strategy"],
    priority: "High",
    dueDate: isoInHours(18),
    status: "Scheduled",
    context:
      "Board prep is scheduled for tomorrow morning. Packet includes strategic priorities, investor updates, and operating risks.",
    nextAction: "Review packet tonight and mark any slides requiring CFO revision.",
    dependencies: ["Board packet", "CFO update"],
    riskLevel: "Moderate",
    businessImpact: "Strategic Outcome",
    complianceSensitivity: "None",
    recommendedAction: "Reserve 45 minutes after the investor call to review the packet.",
    lastUpdated: isoInHours(-6),
    createdDate: isoInHours(-30),
    auditTrail: []
  }
];

export const approvals: ApprovalItem[] = [
  {
    id: "approval-1001",
    taskId: "PHARMDIQ-1001",
    taskTitle: "Approve deviation response package before QA review",
    actionType: "Email Reply",
    status: "Pending",
    recipient: "VP Quality",
    draftSummary: "Draft approval response confirming review of the deviation package and requesting final evidence attachment.",
    riskNote: "Compliance-sensitive. Must be approved by founder before sending.",
    createdAt: isoInHours(-1)
  },
  {
    id: "approval-1002",
    taskId: "PHARMDIQ-1003",
    taskTitle: "Resolve vendor onboarding delay for stability testing",
    actionType: "Delegation Message",
    status: "Draft",
    recipient: "Operations Lead",
    draftSummary: "Draft delegation asking for vendor recovery plan, revised dates, and QA impact assessment.",
    riskNote: "Operational continuity risk if timeline slips.",
    createdAt: isoInHours(-3)
  }
];

export const integrations: IntegrationDescriptor[] = [
  {
    id: "outlook",
    provider: "Microsoft Outlook",
    status: "Not Connected",
    purpose: "Read-only email previews and bounded calendar event previews. Calendar ingestion is mock validated; no event writes and no automatic task creation are enabled.",
    requiredSecrets: ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "MICROSOFT_TENANT_ID"],
    leastPrivilegeScopes: ["Mail.Read", "Calendars.Read", "offline_access"],
    nextStep: "Mock-first email and calendar retrieval are available. Live tenant validation, production readiness, and all write access remain blocked."
  },
  {
    id: "teams",
    provider: "Microsoft Teams",
    status: "Not Connected",
    purpose: "Read-only meeting metadata and bounded transcript evidence for advisory action-item candidates.",
    requiredSecrets: ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "MICROSOFT_TENANT_ID"],
    leastPrivilegeScopes: ["Calendars.Read", "OnlineMeetings.Read (future live)", "OnlineMeetingTranscript.Read.All (future live)"],
    nextStep: "Mock validation is available. Live consent, transcript tenant policy, provider validation, migration, staging, and production remain blocked.",
    capabilities: [
      { name: "Meeting discovery", status: "mock_ready", detail: "Bounded read-only meeting discovery is implemented and mock validated." },
      { name: "Transcript retrieval", status: "tenant_policy_required", detail: "Mock normalized transcript retrieval is ready; live availability depends on Graph access and Teams tenant policy." },
      { name: "Source Record persistence", status: "migration_dependency", detail: "Owner-scoped immutable persistence is mock validated; the reviewed migration remains NOT EXECUTED." },
      { name: "Advisory action extraction", status: "mock_ready", detail: "In-memory candidates require human review; no Task is created." }
    ],
    permissionNote: "Calendars.Read is supported. OnlineMeetings.Read and OnlineMeetingTranscript.Read.All are documented for future live use only. No write permission is requested.",
    liveValidationNote: "Live Graph access and transcript availability are unvalidated; permission alone does not guarantee transcript access.",
    writeAccess: false
  },
  {
    id: "zoom",
    provider: "Zoom",
    status: "Not Connected",
    purpose: "Read-only meeting metadata and bounded transcript evidence for advisory action-item candidates.",
    requiredSecrets: ["ZOOM_CLIENT_ID", "ZOOM_CLIENT_SECRET"],
    leastPrivilegeScopes: [
      "meeting:read:list_meetings",
      "meeting:read:meeting",
      "cloud_recording:read:list_recording_files",
      "cloud_recording:read:meeting_transcript"
    ],
    nextStep: "Mock validation is available. Live consent, provider validation, transcript policy, migration, staging, and production remain blocked.",
    capabilities: [
      { name: "Meeting discovery", status: "mock_ready", detail: "Bounded read-only meeting discovery is implemented and mock validated." },
      { name: "Meeting detail normalization", status: "mock_ready", detail: "Provider-neutral meeting detail normalization is implemented and mock validated." },
      { name: "Recording/transcript metadata", status: "mock_ready", detail: "Recording metadata and transcript availability are mock validated; media download remains disabled." },
      { name: "Safe transcript download boundary", status: "download_security_ready", detail: "Mock redirect and host validation passed; live host policy and OAuth forwarding remain unvalidated." },
      { name: "Source Record persistence", status: "migration_dependency", detail: "Owner-scoped immutable persistence is mock validated; the reviewed migration remains NOT EXECUTED." },
      { name: "Advisory action extraction", status: "mock_ready", detail: "In-memory candidates are grounded, explainable, and require human review; no Task is created." }
    ],
    permissionNote: "Only the four documented read-only Zoom permissions are represented. No write permission is requested; admin and master scopes are also excluded.",
    liveValidationNote: "No live Zoom consent or provider validation has occurred. Transcript availability and safe download are mock validated only.",
    writeAccess: false
  },
  {
    id: "twilio",
    provider: "Twilio",
    status: "Not Connected",
    purpose: "Read-only SMS and call-log evidence for advisory action-item candidates, including missed calls, callback requirements, and urgent-approval indicators.",
    requiredSecrets: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_API_KEY_SID", "TWILIO_API_KEY_SECRET", "TWILIO_WEBHOOK_PUBLIC_URL"],
    leastPrivilegeScopes: ["Messages read (list)", "Calls read (list)"],
    nextStep: "Mock validation is available. Live credentials, webhook ingress, durable replay storage, provider validation, migration, staging, and production remain blocked.",
    capabilities: [
      { name: "SMS retrieval", status: "mock_ready", detail: "Bounded read-only message retrieval is implemented and mock validated; the default transport is synthetic." },
      { name: "Call-log retrieval", status: "mock_ready", detail: "Bounded read-only call retrieval is implemented and mock validated; missed, busy, failed, and no-answer outcomes are normalized." },
      { name: "Signed webhook validation", status: "mock_ready", detail: "Official Twilio signature helpers validate against a server-configured exact URL; request headers are never used to derive it." },
      { name: "Webhook replay protection", status: "provider_unvalidated", detail: "Replay protection is bounded and process-local; it does not survive a restart or span instances." },
      { name: "Webhook ingress", status: "production_blocked", detail: "No webhook route is exposed. Live ingress, TLS termination, and URL registration remain engineering gates." },
      { name: "Source Record persistence", status: "migration_dependency", detail: "Owner-scoped immutable persistence is mock validated; the reviewed migration remains NOT EXECUTED." },
      { name: "Advisory action extraction", status: "mock_ready", detail: "In-memory candidates from SMS action language and missed-call metadata require human review; no Task is created." }
    ],
    permissionNote: "Twilio has no OAuth scope model here. The Account Auth Token is required for webhook signature validation and cannot be replaced by an API Key Secret; a read-only API Key is proposed for retrieval. No write, call-control, recording, or delete capability is requested.",
    liveValidationNote: "No live Twilio credential, request, or webhook has been used. Account retention limits, live signature traffic, and Auth Token rotation are unvalidated.",
    writeAccess: false
  },
  {
    id: "manual",
    provider: "Manual Entry",
    status: "Connected",
    purpose: "Founder or assistant-entered tasks from live conversations and quick decisions.",
    requiredSecrets: [],
    leastPrivilegeScopes: ["Authenticated dashboard access"],
    nextStep: "Ready for Phase 1 use."
  },
  {
    id: "documents",
    provider: "Uploaded Documents",
    status: "Not Connected",
    purpose: "Board packets, meeting notes, quality documents, and executive briefing files.",
    requiredSecrets: ["OPENAI_API_KEY", "DATABASE_URL"],
    leastPrivilegeScopes: ["Private upload storage"],
    nextStep: "Add secure document storage before enabling uploads."
  }
];
