"use client";

import { useId, useState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { renameRoom } from "@/app/actions/tote-moves";
import { cleanRoom } from "@/lib/tote-rooms";

type Saved = { ok: true } | { ok: false; error: string };
export interface RoomSave {
  text: string;
  save: (name: string) => Promise<Saved>;
}

/** Name a room. One button per thing the name can change, the likeliest first. */
export function RoomForm({ label, start = "", saves, onClose }: { label: string; start?: string; saves: RoomSave[]; onClose: () => void }) {
  const id = useId();
  const [name, setName] = useState(start);
  const [busy, setBusy] = useState(-1);
  const [error, setError] = useState("");
  const go = async (i: number) => {
    const to = cleanRoom(name);
    if (!to) return setError("Type a name for the room.");
    if (to === start) return onClose();
    setBusy(i);
    setError("");
    const r = await saves[i].save(to).catch(() => ({ ok: false as const, error: "That didn't save. Try again." }));
    setBusy(-1);
    if (r.ok) onClose();
    else setError(r.error);
  };
  return (
    <form
      className="mt-3 rounded-[var(--r-in,12px)] bg-[var(--page,#F1F4F8)] p-4"
      onSubmit={(e) => {
        e.preventDefault();
        go(0);
      }}
    >
      <label htmlFor={id} className="font-bold">
        {label}
      </label>
      <input
        id={id}
        autoFocus
        onFocus={(e) => e.target.select()}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Emma's room"
        maxLength={40}
        autoComplete="off"
        autoCapitalize="words"
        className="mt-2 w-full rounded-[var(--r-in,12px)] border border-[#C9D3E0] bg-white px-3.5 py-3 text-base text-[#0E1A2B] outline-none placeholder:text-[#66758A] focus:border-[var(--deep,#0E1A2B)] focus:ring-2 focus:ring-[#0E1A2B]/15"
      />
      {error && (
        <p className="mt-2 font-semibold text-red-700" role="alert">
          {error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {saves.map((s, i) => (
          <button
            key={s.text}
            type={i ? "button" : "submit"}
            onClick={i ? () => go(i) : undefined}
            disabled={busy >= 0}
            className={`flex min-h-11 items-center gap-2 rounded-[var(--r-btn,12px)] px-4 font-bold disabled:opacity-60 ${i ? "bg-white ring-1 ring-[#C9D3E0]" : "bg-[var(--deep,#0E1A2B)] text-white"}`}
          >
            {busy === i && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {s.text}
          </button>
        ))}
        <button type="button" onClick={onClose} disabled={busy >= 0} className="min-h-11 px-3 font-bold underline underline-offset-4">
          Cancel
        </button>
      </div>
    </form>
  );
}

/** A room over its totes in the list, with its name to change. tote: any tote in it */
export function RoomHeading({ room, count, tote, rental, onRenamed }: { room: string; count: number; /** Not set: it can't be renamed */ tote?: string; rental?: string; onRenamed: (to: string) => void }) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h3 className="min-w-0 text-lg font-extrabold [overflow-wrap:anywhere]">
          {room} <span className="font-normal text-[#56657B]">{count}</span>
        </h3>
        {tote && !editing && (
          <button type="button" onClick={() => setEditing(true)} aria-label={`Rename ${room}`} className="-mr-2 flex min-h-11 shrink-0 items-center gap-1.5 px-2 font-bold text-[#3F5068] underline-offset-4 hover:underline">
            <Pencil className="h-4 w-4" aria-hidden /> Rename
          </button>
        )}
      </div>
      {tote && editing && (
        <div className="mb-3">
          <RoomForm
            label={`New name for ${room}`}
            start={room}
            onClose={() => setEditing(false)}
            saves={[
              {
                text: "Save",
                save: async (to) => {
                  const r = await renameRoom(tote, room, to, rental);
                  if (r.ok) onRenamed(to);
                  return r;
                },
              },
            ]}
          />
        </div>
      )}
    </>
  );
}
