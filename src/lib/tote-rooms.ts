// The rooms in a packing list. A room is just the name on its totes, so
// everyone packing sees the same ones, and renaming it renames it on all of them.

export interface Room {
  name: string;
  /** Totes going there */
  count: number;
}

const COMMON = ["Kitchen", "Living Room", "Bedroom", "Kids Bedroom", "Bathroom", "Office", "Garage", "Laundry", "Basement"];

export const cleanRoom = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 40);
export const sameRoom = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function roomsOf(totes: { room: string | null }[]): Room[] {
  const rooms: Room[] = [];
  for (const { room } of totes) {
    if (!room) continue;
    const had = rooms.find((r) => r.name === room);
    if (had) had.count++;
    else rooms.push({ name: room, count: 1 });
  }
  return rooms.sort((a, b) => a.name.localeCompare(b.name));
}

/** What to offer: the rooms they've named, then the usual ones */
export function roomChoices(rooms: Room[], picked: string): string[] {
  const mine = rooms.map((r) => r.name);
  if (picked && !mine.includes(picked)) mine.unshift(picked);
  return [...mine, ...COMMON.filter((c) => !mine.some((m) => sameRoom(m, c)))];
}
