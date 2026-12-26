// Roughly how long the work between two moments took. We only look at timestamps in the agent's session logs and
// throw away long pauses (sleep, usage limits, a day off). This is a guess for curiosity, not time tracking.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const PAUSE = 20 * 60_000;
const BLIND_LIMIT = 2; // hours: the most we count when there are no logs

export function activeHours(marks: number[], from: number, to: number): number {
  const inside = marks.filter(m => m > from && m < to).sort((a, b) => a - b);
  if (!inside.length) return Math.min((to - from) / 3_600_000, BLIND_LIMIT);
  let sum = 0;
  let last = from;
  for (const m of [...inside, to]) {
    if (m - last <= PAUSE) sum += m - last;
    last = m;
  }
  return sum / 3_600_000;
}

/** Any .jsonl files with "timestamp":"2026-01-31T12:00:00Z" in them will do, Claude Code writes exactly these. */
export function sessionMarks(folder: string, from: number): number[] {
  if (!folder || !existsSync(folder)) return [];
  const marks: number[] = [];
  for (const name of readdirSync(folder, { recursive: true }) as string[]) {
    if (!name.endsWith('.jsonl')) continue;
    const file = join(folder, name);
    if (statSync(file).mtimeMs < from) continue;
    for (const hit of readFileSync(file, 'utf8').matchAll(/"timestamp":\s*"([^"]+)"/g)) marks.push(Date.parse(hit[1]));
  }
  return marks;
}
