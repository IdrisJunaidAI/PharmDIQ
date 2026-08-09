import { expect } from "vitest";
import type { E2EWorkflowExecution, E2EWorkflowFinalStatus } from "@/domains/tests/e2e/e2e-test-harness";
import { e2eUnsafeMarkers } from "@/domains/tests/e2e/e2e-fixtures";

/** Asserts that an e2e workflow result remains advisory and does not persist operational records. */
export function expectAdvisoryOnlyResult(execution: E2EWorkflowExecution) {
  expect(execution.result.taskRecordCreated).toBe(false);
  expect(execution.result.taskRecordUpdated).toBe(false);
  expect(execution.result.reviewQueuePersisted).toBe(false);
  expect(execution.result.externalMutationAttempted).toBe(false);
  expect(execution.sourceRecordAfter).toEqual(execution.sourceRecordBefore);
  expect(execution.existingRecordsAfter).toBe(execution.existingRecordsBefore);

  if (execution.candidate) {
    expect((execution.candidate as { id?: string; taskId?: string; reviewQueueId?: string }).id).toBeUndefined();
    expect((execution.candidate as { id?: string; taskId?: string; reviewQueueId?: string }).taskId).toBeUndefined();
    expect((execution.candidate as { id?: string; taskId?: string; reviewQueueId?: string }).reviewQueueId).toBeUndefined();
  }
}

/** Asserts that the e2e workflow did not expose synthetic unsafe markers or real secret-shaped values. */
export function expectNoUnsafeE2ELeak(value: unknown) {
  const serialized = JSON.stringify(value);

  Object.values(e2eUnsafeMarkers).forEach((marker) => {
    expect(serialized).not.toContain(marker);
  });
  expect(serialized).not.toMatch(/authorization\s*:\s*bearer/i);
  expect(serialized).not.toMatch(/access_token=/i);
  expect(serialized).not.toMatch(/refresh_token=/i);
  expect(serialized).not.toMatch(/api_key=/i);
  expect(serialized).not.toContain("E2E_FULL_MAILBOX_BODY");
}

/** Asserts that a workflow can be traced from result to source, candidate, and audit chain. */
export function expectTraceableWorkflow(execution: E2EWorkflowExecution) {
  expect(execution.result.workflowId).toEqual(expect.any(String));
  expect(execution.result.requestId).toEqual(expect.any(String));
  expect(execution.result.correlationId).toEqual(expect.any(String));
  expect(execution.result.sourceRecordId).toEqual(expect.any(String));
  expect(execution.result.taskCandidateIds.length).toBeGreaterThanOrEqual(1);
  expect(execution.result.auditEventIds.length).toBeGreaterThanOrEqual(1);
  expect(execution.auditEvents.every((event) => event.correlationId === execution.result.correlationId)).toBe(true);
  expect(execution.auditEvents.every((event) => event.requestId === execution.result.requestId)).toBe(true);
  expect(execution.auditEvents.some((event) => event.sourceRecordIds.includes(execution.result.sourceRecordId as string))).toBe(
    true
  );
}

/** Asserts the final safe advisory status emitted by a workflow. */
export function expectFinalStatus(execution: E2EWorkflowExecution, status: E2EWorkflowFinalStatus) {
  expect(execution.result.finalStatus).toBe(status);
}
