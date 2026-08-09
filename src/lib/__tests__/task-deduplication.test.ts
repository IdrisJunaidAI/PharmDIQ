import { describe, expect, it } from "vitest";
import { findPotentialDuplicate } from "@/lib/task-deduplication";
import { tasks } from "@/lib/sample-data";

describe("findPotentialDuplicate", () => {
  it("matches an existing task by source reference", () => {
    const duplicate = findPotentialDuplicate(
      {
        title: "Approve the QA package",
        companyOrBusinessUnit: "PharmDIQ Quality Operations",
        source: "Outlook Email",
        sourceReference: "MSG-A1D9-QA",
        context: "Please approve the package",
        nextAction: "Approve",
        recommendedAction: "Review and approve"
      },
      tasks
    );

    expect(duplicate?.task.id).toBe("PHARMDIQ-1001");
    expect(duplicate?.confidence).toBe(1);
  });
});
