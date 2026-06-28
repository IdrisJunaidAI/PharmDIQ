import { extractedTaskArraySchema } from "@/lib/validation";
import type { TaskDraft, TaskSource } from "@/lib/types";

interface TaskExtractionInput {
  source: TaskSource;
  sourceReference?: string;
  content: string;
  companyHint?: string;
}

function heuristicExtractTasks(input: TaskExtractionInput): TaskDraft[] {
  const firstSentence = input.content.split(/[.\n]/).find(Boolean)?.trim() ?? "Review source communication";

  return [
    {
      title: firstSentence.slice(0, 160),
      companyOrBusinessUnit: input.companyHint ?? "Founder Office",
      source: input.source,
      sourceReference: input.sourceReference,
      priority: /urgent|deadline|approval|compliance|regulatory|patient safety/i.test(input.content) ? "Critical" : "Medium",
      status: "New",
      context: input.content.slice(0, 2000),
      nextAction: "Review the captured communication and confirm the correct owner, deadline, and response path.",
      dependencies: [],
      riskLevel: /patient safety|inspection|regulatory|compliance/i.test(input.content) ? "High" : "Low",
      businessImpact: /investor|financ/i.test(input.content) ? "Financial Exposure" : "Team Productivity",
      complianceSensitivity: /patient safety/i.test(input.content)
        ? "Patient Safety"
        : /inspection/i.test(input.content)
          ? "Inspection Readiness"
          : /regulatory|compliance/i.test(input.content)
            ? "Regulatory"
            : "None",
      recommendedAction: "Confirm whether this should become an active PharmDIQ task before notifying anyone externally."
    }
  ];
}

export async function extractTasksFromText(input: TaskExtractionInput): Promise<TaskDraft[]> {
  if (!process.env.OPENAI_API_KEY) {
    return heuristicExtractTasks(input);
  }

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: process.env.OPENAI_TASK_MODEL ?? "gpt-4.1-mini",
      input: [
        {
          role: "system",
          content:
            "Extract executive tasks for PharmDIQ. Return only structured JSON. Never draft or send external communication. Treat pharma compliance, patient safety, audits, regulatory deadlines, investor items, client escalations, and founder approvals as high risk."
        },
        {
          role: "user",
          content: JSON.stringify(input)
        }
      ],
      text: {
        format: {
          type: "json_schema",
          name: "pharmdiq_task_extraction",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              tasks: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    title: { type: "string" },
                    companyOrBusinessUnit: { type: "string" },
                    source: { type: "string" },
                    sourceReference: { type: "string" },
                    owner: { type: "string" },
                    requestor: { type: "string" },
                    stakeholders: { type: "array", items: { type: "string" } },
                    priority: { type: "string", enum: ["Critical", "High", "Medium", "Low"] },
                    dueDate: { type: "string" },
                    status: {
                      type: "string",
                      enum: [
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
                      ]
                    },
                    context: { type: "string" },
                    nextAction: { type: "string" },
                    dependencies: { type: "array", items: { type: "string" } },
                    riskLevel: { type: "string", enum: ["None", "Low", "Moderate", "High", "Severe"] },
                    businessImpact: {
                      type: "string",
                      enum: [
                        "Informational",
                        "Team Productivity",
                        "Customer Relationship",
                        "Compliance Exposure",
                        "Financial Exposure",
                        "Strategic Outcome",
                        "Operational Continuity"
                      ]
                    },
                    complianceSensitivity: {
                      type: "string",
                      enum: [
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
                      ]
                    },
                    recommendedAction: { type: "string" }
                  },
                  required: [
                    "title",
                    "companyOrBusinessUnit",
                    "source",
                    "context",
                    "nextAction",
                    "recommendedAction"
                  ]
                }
              }
            },
            required: ["tasks"]
          }
        }
      }
    })
  });

  if (!response.ok) {
    throw new Error(`Task extraction failed with status ${response.status}`);
  }

  const json = (await response.json()) as { output_text?: string };
  const parsed = extractedTaskArraySchema.parse(JSON.parse(json.output_text ?? "{\"tasks\":[]}"));
  return parsed.tasks;
}
