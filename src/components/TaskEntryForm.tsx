"use client";

import { FormEvent, useState } from "react";
import { CheckCircle2, Plus, ShieldCheck } from "lucide-react";
import { businessImpacts, complianceSensitivities, riskLevels, taskPriorities } from "@/lib/types";

type SubmitStatus = "idle" | "saving" | "saved" | "error";

export function TaskEntryForm() {
  const [status, setStatus] = useState<SubmitStatus>("idle");
  const [message, setMessage] = useState("External actions stay blocked until approval.");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("saving");

    const formData = new FormData(event.currentTarget);
    const dueDateValue = String(formData.get("dueDate") ?? "");
    const payload = {
      title: String(formData.get("title") ?? ""),
      companyOrBusinessUnit: String(formData.get("companyOrBusinessUnit") ?? ""),
      source: "Manual",
      owner: String(formData.get("owner") ?? ""),
      requestor: String(formData.get("requestor") ?? ""),
      stakeholders: String(formData.get("stakeholders") ?? "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
      priority: String(formData.get("priority") ?? "Medium"),
      dueDate: dueDateValue ? new Date(dueDateValue).toISOString() : undefined,
      status: "New",
      context: String(formData.get("context") ?? ""),
      nextAction: String(formData.get("nextAction") ?? ""),
      dependencies: String(formData.get("dependencies") ?? "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
      riskLevel: String(formData.get("riskLevel") ?? "Low"),
      businessImpact: String(formData.get("businessImpact") ?? "Team Productivity"),
      complianceSensitivity: String(formData.get("complianceSensitivity") ?? "None"),
      recommendedAction: String(formData.get("recommendedAction") ?? "")
    };

    const response = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      setStatus("error");
      setMessage("Task could not be validated. Check the required fields.");
      return;
    }

    const json = (await response.json()) as { task: { id: string } };
    setStatus("saved");
    setMessage(`Captured ${json.task.id}. Database persistence activates when DATABASE_URL is configured.`);
    event.currentTarget.reset();
  }

  return (
    <form className="task-form" onSubmit={onSubmit}>
      <div className="form-header">
        <div>
          <p className="eyebrow">Manual Capture</p>
          <h2>New executive task</h2>
        </div>
        <ShieldCheck size={20} aria-hidden="true" />
      </div>

      <label>
        Task title
        <input name="title" required minLength={5} placeholder="Approve board packet revisions" />
      </label>

      <div className="form-grid two">
        <label>
          Company or unit
          <input name="companyOrBusinessUnit" required placeholder="Founder Office" />
        </label>
        <label>
          Owner
          <input name="owner" placeholder="Founder" />
        </label>
      </div>

      <div className="form-grid three">
        <label>
          Priority
          <select name="priority" defaultValue="Medium">
            {taskPriorities.map((priority) => (
              <option key={priority}>{priority}</option>
            ))}
          </select>
        </label>
        <label>
          Due date
          <input name="dueDate" type="datetime-local" />
        </label>
        <label>
          Requestor
          <input name="requestor" placeholder="CFO" />
        </label>
      </div>

      <label>
        Context
        <textarea name="context" required minLength={10} rows={4} placeholder="Capture the source context, decision needed, and relevant risk." />
      </label>

      <label>
        Next action
        <input name="nextAction" required minLength={5} placeholder="Review packet and approve revisions" />
      </label>

      <div className="form-grid three">
        <label>
          Risk
          <select name="riskLevel" defaultValue="Low">
            {riskLevels.map((risk) => (
              <option key={risk}>{risk}</option>
            ))}
          </select>
        </label>
        <label>
          Business impact
          <select name="businessImpact" defaultValue="Team Productivity">
            {businessImpacts.map((impact) => (
              <option key={impact}>{impact}</option>
            ))}
          </select>
        </label>
        <label>
          Compliance
          <select name="complianceSensitivity" defaultValue="None">
            {complianceSensitivities.map((sensitivity) => (
              <option key={sensitivity}>{sensitivity}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="form-grid two">
        <label>
          Stakeholders
          <input name="stakeholders" placeholder="QA, Finance, Legal" />
        </label>
        <label>
          Dependencies
          <input name="dependencies" placeholder="Packet, scorecard, redline" />
        </label>
      </div>

      <label>
        Recommended action
        <input name="recommendedAction" required minLength={5} placeholder="Rank this for founder review before noon" />
      </label>

      <div className="form-actions">
        <p className={status === "error" ? "form-message error" : "form-message"}>
          {status === "saved" && <CheckCircle2 size={16} aria-hidden="true" />}
          {message}
        </p>
        <button className="primary-button" type="submit" disabled={status === "saving"}>
          <Plus size={17} aria-hidden="true" />
          <span>{status === "saving" ? "Capturing" : "Capture task"}</span>
        </button>
      </div>
    </form>
  );
}
