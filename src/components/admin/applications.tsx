// Applying to be an affiliate or a promoter: what they wrote. Each program's
// own page adds its agreement.

import { NavRow, Panel, Rows, adminDay } from "@/components/admin/ui";

export interface Applicant {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  business_name: string | null;
  is_pro?: boolean | null;
  completed_jobs?: number | null;
}

export const applicantName = (a: Applicant) => a.business_name || [a.first_name, a.last_name].filter(Boolean).join(" ") || a.email || "Someone";
export const AUDIENCE: Record<string, string> = { none: "No following yet", small: "Small", medium: "Medium", large: "Large" };
const DECIDED: Record<string, string> = { approved: "Approved", rejected: "Turned down", withdrawn: "Withdrew it" };

export function About({ applicant, answers, submitted, status, reviewed, notes }: { applicant: Applicant; answers: [string, string][]; submitted: string; status: string; reviewed: string | null; notes: string | null }) {
  return (
    <>
      <Panel>
        <Rows>
          <NavRow
            href={`/dashboard/admin/people/${applicant.id}`}
            title={[applicant.first_name, applicant.last_name].filter(Boolean).join(" ") || applicantName(applicant)}
            detail={[applicant.email, applicant.completed_jobs ? `${applicant.completed_jobs} jobs done` : null, applicant.is_pro ? "on Pro" : null].filter(Boolean).join(", ")}
            value={status === "pending" ? `Applied ${adminDay(submitted)}` : `${DECIDED[status] ?? status}${reviewed ? ` ${adminDay(reviewed)}` : ""}`}
          />
        </Rows>
      </Panel>
      <section className="space-y-4 rounded-2xl bg-slate-900 p-4">
        {answers.map(([q, a]) => (
          <div key={q}>
            <h2 className="text-sm text-slate-400">{q}</h2>
            <p className="mt-0.5 whitespace-pre-wrap text-white">{a || "Not answered"}</p>
          </div>
        ))}
        {notes && (
          <div>
            <h2 className="text-sm text-slate-400">Your notes</h2>
            <p className="mt-0.5 whitespace-pre-wrap text-slate-300">{notes}</p>
          </div>
        )}
      </section>
    </>
  );
}

/** Someone waiting on an answer, then everyone answered before */
export function ApplicationRows({ rows, base }: { rows: { id: string; status: string; submitted_at: string; reviewed_at: string | null; applicant: Applicant; line?: string }[]; base: string }) {
  return (
    <Rows>
      {rows.map((r) => (
        <NavRow
          key={r.id}
          href={`${base}/${r.id}`}
          title={applicantName(r.applicant)}
          detail={r.line || r.applicant.email}
          value={r.status === "pending" ? adminDay(r.submitted_at) : DECIDED[r.status] ?? r.status}
          tone={r.status === "approved" ? "good" : "quiet"}
        />
      ))}
    </Rows>
  );
}
