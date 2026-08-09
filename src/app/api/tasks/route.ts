import { NextResponse } from "next/server";
import { findPotentialDuplicate } from "@/lib/task-deduplication";
import { createManualTask, listTasks } from "@/lib/task-repository";
import { manualTaskSchema } from "@/lib/validation";

export async function GET() {
  return NextResponse.json({ tasks: await listTasks() });
}

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = manualTaskSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid task payload", issues: parsed.error.flatten() }, { status: 400 });
  }

  const existingTasks = await listTasks();
  const duplicate = findPotentialDuplicate(parsed.data, existingTasks);

  if (duplicate && duplicate.confidence >= 0.98) {
    return NextResponse.json({
      task: duplicate.task,
      duplicate: {
        confidence: duplicate.confidence,
        reason: duplicate.reason
      },
      action: "existing_task_returned"
    });
  }

  const task = await createManualTask(parsed.data);
  return NextResponse.json({ task, action: "created" }, { status: 201 });
}
