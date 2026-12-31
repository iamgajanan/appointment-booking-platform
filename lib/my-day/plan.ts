export type Range = { start: number; end: number };
export type Visit = Range & { id: string };
type Moved = { id: string; start: number; end: number };

export const MINUTE = 60_000;
/** Customers are asked, not just told, when their visit moves by more than this. */
export const ASK_AFTER_MINUTES = 30;

const overlaps = (a: Range, b: Range) => a.start < b.end && a.end > b.start;

/** Whether someone is working and free for the whole of a visit. */
export const isFree = (visit: Range, working: Range[], busy: Range[]) =>
  working.some((period) => visit.start >= period.start && visit.end <= period.end) && !busy.some((item) => overlaps(visit, item));

/** The first start, from a moment on, at which a visit of this length fits. */
function firstFit(from: number, length: number, working: Range[], blocks: Range[]) {
  for (const period of [...working].sort((a, b) => a.start - b.start)) {
    let start = Math.max(from, period.start);
    for (const block of [...blocks].sort((a, b) => a.start - b.start)) if (overlaps({ start, end: start + length }, block)) start = block.end;
    if (start + length <= period.end) return start;
  }
  return null;
}

type Options = {
  /** Still to come, with one person, on one day. */
  visits: Visit[];
  breakStart: number;
  breakEnd: number;
  /** Time this business keeps between visits. Shorter gaps that were already there stay. */
  bufferMinutes: number;
  working: Range[];
  blocks: Range[];
};

/**
 * Moves the visits that a break delays, each by as little as possible: free gaps absorb the delay, and
 * visits after such a gap keep their time. `overflow` lists those that no longer fit in the day.
 */
export function planBreak({ visits, breakStart, breakEnd, bufferMinutes, working, blocks }: Options): { moves: Moved[]; overflow: string[] } {
  const moves: Moved[] = [];
  const overflow: string[] = [];
  let free = breakEnd;
  let previousEnd: number | null = null;

  for (const visit of visits.filter((item) => item.end > breakStart).sort((a, b) => a.start - b.start)) {
    const gap = previousEnd === null ? 0 : Math.min(bufferMinutes * MINUTE, Math.max(0, visit.start - previousEnd));
    if (visit.start >= free + gap) break;
    const start = firstFit(free + gap, visit.end - visit.start, working, blocks);
    if (start === null) {
      overflow.push(visit.id);
    } else {
      moves.push({ id: visit.id, start, end: start + visit.end - visit.start });
      free = start + visit.end - visit.start;
    }
    previousEnd = visit.end;
  }
  return { moves, overflow };
}

/** When customers should come instead, if the next visit starts this much later. Bookings keep their time. */
export function planLate(visits: Visit[], minutes: number, now: number, withinMinutes = 120) {
  const next = visits.filter((visit) => visit.start > now && visit.start <= now + withinMinutes * MINUTE).sort((a, b) => a.start - b.start);
  if (!next.length) return [];
  const always = [{ start: -Infinity, end: Infinity }];
  return planBreak({ visits: next, breakStart: now, breakEnd: next[0].start + minutes * MINUTE, bufferMinutes: 0, working: always, blocks: [] }).moves;
}
