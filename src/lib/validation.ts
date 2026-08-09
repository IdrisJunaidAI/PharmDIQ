import { z } from "zod";
import {
  businessImpacts,
  complianceSensitivities,
  riskLevels,
  taskPriorities,
  taskSources,
  taskStatuses
} from "@/lib/types";

export const manualTaskSchema = z.object({
  title: z.string().trim().min(5).max(180),
  companyOrBusinessUnit: z.string().trim().min(2).max(120),
  source: z.enum(taskSources).default("Manual"),
  sourceReference: z.string().trim().max(160).optional(),
  owner: z.string().trim().max(120).optional(),
  requestor: z.string().trim().max(120).optional(),
  stakeholders: z.array(z.string().trim().min(1)).default([]),
  priority: z.enum(taskPriorities).default("Medium"),
  dueDate: z.string().datetime().optional(),
  status: z.enum(taskStatuses).default("New"),
  context: z.string().trim().min(10).max(4000),
  nextAction: z.string().trim().min(5).max(1000),
  dependencies: z.array(z.string().trim().min(1)).default([]),
  riskLevel: z.enum(riskLevels).default("Low"),
  businessImpact: z.enum(businessImpacts).default("Team Productivity"),
  complianceSensitivity: z.enum(complianceSensitivities).default("None"),
  recommendedAction: z.string().trim().min(5).max(1200)
});

export const extractedTaskArraySchema = z.object({
  tasks: z.array(manualTaskSchema)
});

export type ManualTaskInput = z.infer<typeof manualTaskSchema>;
