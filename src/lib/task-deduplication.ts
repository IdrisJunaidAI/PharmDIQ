import type { TaskDraft, TaskIntelligence } from "@/lib/types";

function normalize(value = "") {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokenSet(value: string) {
  return new Set(normalize(value).split(" ").filter(Boolean));
}

function similarity(a: string, b: string) {
  const left = tokenSet(a);
  const right = tokenSet(b);

  if (!left.size || !right.size) return 0;

  const intersection = [...left].filter((token) => right.has(token)).length;
  const union = new Set([...left, ...right]).size;
  return intersection / union;
}

export function findPotentialDuplicate(draft: TaskDraft, existingTasks: TaskIntelligence[]) {
  const sourceReference = draft.sourceReference?.toLowerCase();

  const directSourceMatch = existingTasks.find(
    (task) =>
      sourceReference &&
      task.source === draft.source &&
      task.sourceReference?.toLowerCase() === sourceReference &&
      task.status !== "Archived"
  );

  if (directSourceMatch) {
    return { task: directSourceMatch, confidence: 1, reason: "source_reference_match" as const };
  }

  const scored = existingTasks
    .filter((task) => task.status !== "Archived")
    .map((task) => {
      const titleScore = similarity(draft.title, task.title);
      const contextScore = similarity(draft.context, task.context);
      const companyScore =
        normalize(draft.companyOrBusinessUnit) === normalize(task.companyOrBusinessUnit) ? 0.15 : 0;

      return {
        task,
        confidence: Math.min(titleScore * 0.7 + contextScore * 0.2 + companyScore, 0.99),
        reason: "semantic_overlap" as const
      };
    })
    .sort((a, b) => b.confidence - a.confidence);

  return scored[0]?.confidence >= 0.72 ? scored[0] : null;
}
