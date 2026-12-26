"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, Search } from "lucide-react";
import { ROLE_LABEL, STATUS_FILTERS, findPeople, personName, planLabel, type Person, type Role, type StatusFilter } from "@/lib/admin-people";
import { AdminPage, NavRow, Panel, Rows, ago, smallBtn } from "@/components/admin/ui";
import InstallerOutreachModal from "@/components/admin/InstallerOutreachModal";
import { inputCls } from "@/components/dashboard/ui";

const WHO: (Role | "all")[] = ["all", "installer", "rental", "realtor", "affiliate", "promoter", "partner"];
const PAGE = 40;

function line(p: Person): string {
  const place = [p.city, p.state].filter(Boolean).join(" ");
  const what = p.business_name && p.business_name !== personName(p) ? p.business_name : p.rental?.name ?? p.brokerage ?? (personName(p) === p.email ? null : p.email);
  return [what, place, p.jobs ? `${p.jobs} ${p.jobs === 1 ? "job" : "jobs"}` : null, `seen ${ago(p.last_login_at)}`].filter(Boolean).join(", ");
}

export default function PeopleClient({ people, first }: { people: Person[]; first: { q: string; who: Role | "all"; status: StatusFilter } }) {
  const router = useRouter();
  const [q, setQ] = useState(first.q);
  const [who, setWho] = useState(first.who);
  const [status, setStatus] = useState(first.status);
  const [shown, setShown] = useState(PAGE);
  const [emailing, setEmailing] = useState<string[] | null>(null);

  // The address keeps the search, so coming back from a person lands here
  useEffect(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set("q", q.trim());
    if (who !== "all") p.set("who", who);
    if (status !== "any") p.set("status", status);
    window.history.replaceState(window.history.state, "", `/dashboard/admin/people${p.size ? `?${p}` : ""}`);
    setShown(PAGE);
  }, [q, who, status]);

  const list = useMemo(() => findPeople(people, q, who, status), [people, q, who, status]);
  const count = (r: Role | "all") => (r === "all" ? people.length : people.filter((p) => p.roles.includes(r)).length);
  const withEmail = list.filter((p) => p.email);

  return (
    <AdminPage
      title="People"
      subtitle={list.length === people.length ? `${people.length} accounts` : `${list.length} of ${people.length} accounts`}
      actions={
        withEmail.length > 0 && (
          <button type="button" onClick={() => setEmailing(withEmail.map((p) => p.id))} className={smallBtn}>
            <Mail className="h-4 w-4 text-yellow-400" aria-hidden /> Email {withEmail.length === people.length ? "all" : withEmail.length}
          </button>
        )
      }
    >
      <label className="relative block">
        <span className="sr-only">Find anyone</span>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, business, email or city" className={`${inputCls} pl-10`} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label>
          <span className="sr-only">Who</span>
          <select value={who} onChange={(e) => setWho(e.target.value as Role | "all")} className={`${inputCls} font-semibold`}>
            {WHO.filter((r) => r === "all" || r === who || count(r) > 0).map((r) => (
              <option key={r} value={r}>
                {r === "all" ? "Everyone" : ROLE_LABEL[r]} ({count(r)})
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} className={`${inputCls} font-semibold`}>
            {Object.entries(STATUS_FILTERS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>

      {list.length === 0 ? (
        <div className="rounded-2xl bg-slate-900 p-4">
          <p className="font-bold">Nobody matches that</p>
          <button
            type="button"
            className="min-h-11 text-sm font-semibold text-yellow-400"
            onClick={() => {
              setQ("");
              setWho("all");
              setStatus("any");
            }}
          >
            Show everyone
          </button>
        </div>
      ) : (
        <Panel>
          <Rows>
            {list.slice(0, shown).map((p) => {
              const plan = planLabel(p);
              const installer = p.roles.includes("installer");
              return (
                <NavRow
                  key={p.id}
                  href={`/dashboard/admin/people/${p.id}`}
                  title={personName(p)}
                  detail={line(p)}
                  value={p.is_suspended ? "Locked" : installer ? plan.text : p.roles.map((r) => ROLE_LABEL[r]).join(", ")}
                  tone={p.is_suspended ? "bad" : installer ? plan.tone : "quiet"}
                />
              );
            })}
          </Rows>
          {list.length > shown && (
            <button type="button" onClick={() => setShown((n) => n + PAGE)} className="min-h-12 w-full border-t border-slate-800 font-bold text-yellow-400 hover:bg-slate-800/60">
              Show {Math.min(PAGE, list.length - shown)} more
            </button>
          )}
        </Panel>
      )}

      {emailing && (
        <InstallerOutreachModal
          people={people}
          initialRecipientIds={emailing}
          onClose={() => {
            setEmailing(null);
            router.refresh();
          }}
        />
      )}
    </AdminPage>
  );
}
