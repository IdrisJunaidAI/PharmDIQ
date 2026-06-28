import { describe, expect, it } from "vitest";
import { scoreTask } from "@/lib/task-priority";

describe("scoreTask", () => {
  it("elevates overdue compliance-sensitive founder items", () => {
    const score = scoreTask(
      {
        priority: "Critical",
        dueDate: "2026-06-27T12:00:00.000Z",
        riskLevel: "Severe",
        complianceSensitivity: "Patient Safety",
        status: "Waiting on Founder"
      },
      new Date("2026-06-28T12:00:00.000Z")
    );

    expect(score).toBe(200);
  });

  it("zeroes completed tasks", () => {
    const score = scoreTask({
      priority: "Critical",
      dueDate: "2026-06-27T12:00:00.000Z",
      riskLevel: "Severe",
      complianceSensitivity: "Patient Safety",
      status: "Completed"
    });

    expect(score).toBe(0);
  });
});
