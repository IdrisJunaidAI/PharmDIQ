import { FileClock } from "lucide-react";
import type { DailyReport } from "@/lib/types";

export function DailyReportView({ report }: { report: DailyReport }) {
  return (
    <article className="report-panel">
      <div className="report-header">
        <div>
          <p className="eyebrow">{report.generatedAt} {report.timezone}</p>
          <h2>{report.title}</h2>
          <span>{report.date} | Prepared for {report.preparedFor}</span>
        </div>
        <FileClock size={22} aria-hidden="true" />
      </div>

      <section className="report-section">
        <h3>Executive Summary</h3>
        <p>{report.executiveSummary}</p>
      </section>

      {report.sections.map((section) => (
        <section className="report-section" key={section.title}>
          <h3>{section.title}</h3>
          {section.items.length ? (
            <ul>
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <p>No items in this section.</p>
          )}
        </section>
      ))}

      <section className="report-section">
        <h3>Recommended Action Plan</h3>
        <ol>
          {report.recommendedActionPlan.map((item) => (
            <li key={item}>{item.replace(/^\d+\.\s*/, "")}</li>
          ))}
        </ol>
      </section>
    </article>
  );
}
