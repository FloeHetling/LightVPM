#!/usr/bin/env node
// LightVPM: commands for agents and the start of the board. See: node lvpm.ts help
import { parseArgs } from 'node:util';
import { boardFile, find, open, projects, register } from './src/projects.ts';
import { T, settings } from './src/settings.ts';
import { COLUMNS, KINDS, MARKS, Refusal, type Store } from './src/store.ts';

const C = T.cli;
const text = { type: 'string' } as const;
const flag = { type: 'boolean' } as const;
const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    who: text, project: text, json: flag, force: flag, open: flag, help: flag, key: text, name: text, goal: text,
    col: text, find: text, note: text, by: text, rest: text, title: text, body: text, kind: text, tags: text,
    hours: text, spent: text, assignee: text, author: text, milestone: text, board: text, sessions: text,
  },
});
const [cmd = 'help', a, b] = positionals;

function guess(t: any): string {
  if (t.col === 'done') return t.spent ? T.spent(t.spent) : '';
  if (t.est.from === 'none') return '';
  return t.est.from === 'hand' ? T.hours(t.est.hours) : T.similar(t.est.low, t.est.high);
}
const ids = (list: number[]) => list.map(x => `#${x}`).join(', ');
function line(t: any): string {
  return [
    `#${t.id} ${t.title}`, t.kind !== 'task' && KINDS[t.kind], t.assignee && `@${t.assignee}`, guess(t),
    t.tags && `[${t.tags}]`, t.waits.length && T.waitsFor(ids(t.waits)),
    t.surprise && T.surprise, t.question && C.question(t.question),
  ].filter(Boolean).join(' · ');
}

function id(value: string | undefined): number {
  const n = Number(String(value ?? '').replace('#', ''));
  if (!Number.isInteger(n) || n < 1) throw new Refusal(C.needId);
  return n;
}

function fields(): Record<string, any> {
  const f: Record<string, any> = {};
  for (const name of ['title', 'body', 'kind', 'tags', 'hours', 'spent', 'assignee', 'author'] as const)
    if (o[name] !== undefined) f[name] = o[name];
  if (o.milestone !== undefined) f.milestone_id = o.milestone;
  return f;
}

function print(data: unknown, asText: () => string) {
  console.log(o.json ? JSON.stringify(data, null, 1) : asText());
}

function columns(tasks: any[], names: string[]): string {
  return names.map(c => {
    const mine = tasks.filter(t => t.col === c);
    return mine.length ? `${COLUMNS[c]} (${mine.length})\n${mine.map(t => '  ' + line(t)).join('\n')}` : '';
  }).filter(Boolean).join('\n');
}

const when = (iso: string) => new Date(iso).toLocaleString(T.locale,
  { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const pick = (f: Record<string, any>) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));

function run(s: Store) {
  const say = (n: number) => console.log(line(s.state().tasks.find((t: any) => t.id === n)));
  switch (cmd) {
    case 'board': {
      const { sprint, tasks } = s.state();
      const mine = tasks.filter((t: any) => t.sprint_id === sprint.id);
      return print({ sprint, tasks: mine }, () =>
        `${sprint.name}${sprint.state === 'plan' ? ` (${C.planning})` : ''}${sprint.goal ? `: ${sprint.goal}` : ''}\n`
        + (columns(mine, ['todo', 'doing', 'review', 'demo', 'done']) || C.empty));
    }
    case 'next': {
      const { sprint, tasks } = s.state();
      const free = sprint.state === 'active'
        ? tasks.filter((t: any) => t.col === 'todo' && !t.waits.length && !t.question && ['', s.who].includes(t.assignee))
        : [];
      return print(free, () => free.map(line).join('\n') || C.nothingFree);
    }
    case 'list': {
      const find = (o.find ?? '').toLowerCase();
      if (o.col && !COLUMNS[o.col]) throw new Refusal(T.rules.columnIs(Object.keys(COLUMNS).join(', ')));
      const hits = s.state().tasks.filter((t: any) =>
        (o.col ? t.col === o.col : t.col !== 'dropped') && `${t.title} ${t.body} ${t.tags}`.toLowerCase().includes(find));
      return print(hits, () => columns(hits, Object.keys(COLUMNS)) || C.nothingFound);
    }
    case 'show': {
      const { tasks, deps, milestones } = s.state();
      const t = tasks.find((x: any) => x.id === s.task(id(a)).id);
      const past = s.history(t.id);
      const holds = deps.filter((d: any) => d.blocker === t.id).map((d: any) => d.blocked);
      return print({ ...t, holds, history: past }, () => [
        `${line(t)}\n${COLUMNS[t.col]}${t.author ? `, ${C.ideaBy(t.author)}` : ''}`,
        t.milestone_id && C.milestone(milestones.find((m: any) => m.id === t.milestone_id).name),
        holds.length && C.holds(ids(holds)), t.body && `\n${t.body}`,
        `\n${past.map(h => `${when(h.at)} ${h.who}: ${h.text}`).join('\n')}`,
      ].filter(Boolean).join('\n'));
    }
    case 'log': {
      const past = s.history(undefined, 30);
      return print(past, () =>
        past.map(h => `${when(h.at)} ${h.who}: ${h.task_id ? `#${h.task_id} ${h.title}: ` : ''}${h.text}`).join('\n'));
    }
    case 'add': {
      const n = s.write(() => {
        const made = s.add(a ?? o.title ?? '', fields());
        if (o.col && o.col !== 'backlog') s.move(made, o.col);
        return made;
      });
      return say(n);
    }
    case 'edit': s.edit(id(a), fields()); return say(id(a));
    case 'take': s.take(id(a), o.force); return say(id(a));
    case 'move': case 'review': case 'demo': case 'done': {
      const n = id(a);
      const waits = s.write(() => {
        if (cmd === 'demo') return s.demo(n, b ?? o.note ?? '');
        if (o.note) s.note(n, o.note);
        if (cmd === 'review' && !s.task(n).assignee) s.edit(n, { assignee: s.who });
        return s.move(n, cmd === 'move' ? b ?? '' : cmd);
      });
      if (waits.length) console.log(C.careful(ids(waits)));
      return say(n);
    }
    case 'note': s.note(id(a), b ?? ''); return say(id(a));
    case 'ask': s.ask(id(a), b ?? ''); return say(id(a));
    case 'answer': s.answer(id(a), b ?? ''); return say(id(a));
    case 'block': s.block(id(o.by), id(a)); return say(id(a));
    case 'unblock': s.unblock(id(o.by), id(a)); return say(id(a));
    case 'sprint': {
      if (a === 'start') s.sprintStart();
      else if (a === 'edit') s.sprintEdit(pick({ name: o.name, goal: o.goal }));
      else if (a === 'finish') {
        const r = s.sprintFinish(o.rest);
        return print(r, () => C.finished(r));
      } else throw new Refusal(C.sprintUsage);
      return console.log(`${s.sprint().name}: ${s.sprint().state === 'plan' ? C.planning : C.running}`);
    }
    case 'milestone': {
      if (a === 'add') return console.log(C.milestoneAdded(s.milestoneAdd(pick({ name: b, kind: o.kind, goal: o.goal }))));
      if (a === 'done') s.milestoneDone(id(b));
      else if (a === 'delete') s.milestoneDelete(id(b));
      else throw new Refusal(C.milestoneUsage);
      return console.log(C.ok);
    }
    case 'milestones': {
      const { milestones } = s.state();
      return print(milestones, () => milestones.map((m: any) =>
        `${m.id}. ${m.name} (${MARKS[m.kind]}): ${m.done_at ? C.closed : C.progress(m.done, m.total)}`).join('\n') || C.noMilestones);
    }
    default: throw new Refusal(C.noCommand(cmd));
  }
}

try {
  if (o.help || cmd === 'help') {
    console.log(C.help({
      columns: Object.keys(COLUMNS).join(', '), kinds: Object.keys(KINDS).join('|'), owner: settings.owner, crew: settings.crew,
    }));
  }
  else if (cmd === 'serve') (await import('./src/server.ts')).serve(!!o.open);
  else if (cmd === 'projects') print(projects(), () => projects().map(p => `${p.key}: ${p.name}, ${p.dir}`).join('\n'));
  else if (cmd === 'init') {
    const p = register(process.cwd(), o.key ?? '', { name: o.name, board: o.board, sessions: o.sessions });
    console.log(C.created(p.key, boardFile(p)));
  } else {
    const s = open(find(o.project), o.who ?? process.env.LVPM_WHO ?? settings.captain);
    try { run(s); } finally { s.close(); }
  }
} catch (e) {
  if (!(e instanceof Refusal)) throw e;
  console.error(C.refused(e.message));
  process.exitCode = 1;
}
