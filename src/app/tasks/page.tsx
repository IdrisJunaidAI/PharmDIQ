import { TaskTable } from "@/components/TaskTable";
import { listTasks } from "@/lib/task-repository";
import { sortTasksForExecutiveAction } from "@/lib/task-priority";

export default async function TasksPage() {
  const tasks = sortTasksForExecutiveAction(await listTasks());

  return (
    <div className="page-stack">
      <section className="page-heading">
        <p className="eyebrow">Progressive Task Register</p>
        <h2>Executive tasks</h2>
        <p>Tasks are ranked by priority, due date, risk, founder dependency, and compliance sensitivity.</p>
      </section>

      <section className="panel">
        <TaskTable tasks={tasks} />
      </section>
    </div>
  );
}
