// LightVPM, Light Vicky Project Manager. Команды для агентов и запуск доски: node lvpm.ts help
import { parseArgs } from 'node:util';
import { find, open, projects, register } from './src/projects.ts';
import { COLUMNS, KINDS, MARKS, Refusal, type Store } from './src/store.ts';

const HELP = `LightVPM: доска задач для автора, капитана и мини-агентов.

  serve [--open]                доска в браузере
  init --key btb [--name ...]   завести доску для текущей папки
  projects                      какие проекты есть

  board                         спринт целиком
  next                          что можно взять прямо сейчас
  list [--col backlog] [--find слово]
  show 12                       карточка с историей
  log                           что происходило в проекте

  take 12                       взять в работу (откажет, если занята или ждёт другую)
  review 12 [--note "..."]      сделано, проверьте
  demo 12 "на что смотреть"     показать автору: повиснет у него в «Ждут тебя»
  done 12 [--note "..."]        принято (только автор и капитан)
  note 12 "..."                 заметка в историю
  ask 12 "..."                  вопрос автору, повиснет на карточке
  answer 12 "..."               ответ на вопрос

  add "Название" [поля]         новая задача: в бэклог, с --col todo сразу в спринт
  edit 12 [поля]                поправить
  move 12 todo                  ${Object.keys(COLUMNS).join(', ')}
  block 12 --by 7               12 не начать, пока не готова 7
  unblock 12 --by 7

  sprint start | finish [--rest backlog|next] | edit [--name ...] [--goal ...]
  milestone add "Название" [--kind release] [--goal ...] | done 3 | delete 3
  milestones

Поля: --title --body --kind ${Object.keys(KINDS).join('|')} --tags "звук, ядро" --hours 2 --spent 3
      --assignee --author --milestone 3
Общее: --who мини-1 (или LVPM_WHO), --project btb (или LVPM_PROJECT), --json, --force для take`;

const text = { type: 'string' } as const;
const flag = { type: 'boolean' } as const;
const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    who: text, project: text, json: flag, force: flag, open: flag, help: flag, key: text, name: text, goal: text,
    col: text, find: text, note: text, by: text, rest: text, title: text, body: text, kind: text, tags: text,
    hours: text, spent: text, assignee: text, author: text, milestone: text,
  },
});
const [cmd = 'help', a, b] = positionals;

const hours = (n: number) => `${Math.round(n * 10) / 10} ч`;
function guess(t: any): string {
  if (t.col === 'done') return t.spent ? `ушло ${hours(t.spent)}` : '';
  if (t.est.from === 'none') return '';
  return t.est.from === 'hand' ? hours(t.est.hours) : `похожие ${Math.round(t.est.low * 10) / 10}-${hours(t.est.high)}`;
}
function line(t: any): string {
  return [
    `#${t.id} ${t.title}`, t.kind !== 'task' && KINDS[t.kind], t.assignee && `@${t.assignee}`, guess(t),
    t.tags && `[${t.tags}]`, t.waits.length && `ждёт ${t.waits.map((x: number) => `#${x}`).join(', ')}`,
    t.surprise && 'внезапно', t.question && `ВОПРОС: ${t.question}`,
  ].filter(Boolean).join(' · ');
}

function id(value: string | undefined): number {
  const n = Number(String(value ?? '').replace('#', ''));
  if (!Number.isInteger(n) || n < 1) throw new Refusal('Нужен номер, например 12');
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

const when = (iso: string) => new Date(iso).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
const pick = (f: Record<string, any>) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));

function run(s: Store) {
  const say = (n: number) => console.log(line(s.state().tasks.find((t: any) => t.id === n)));
  switch (cmd) {
    case 'board': {
      const { sprint, tasks } = s.state();
      const mine = tasks.filter((t: any) => t.sprint_id === sprint.id);
      return print({ sprint, tasks: mine }, () =>
        `${sprint.name}${sprint.state === 'plan' ? ' (собираем)' : ''}${sprint.goal ? `: ${sprint.goal}` : ''}\n`
        + (columns(mine, ['todo', 'doing', 'review', 'demo', 'done']) || 'Пусто'));
    }
    case 'next': {
      const { sprint, tasks } = s.state();
      const free = sprint.state === 'active'
        ? tasks.filter((t: any) => t.col === 'todo' && !t.waits.length && !t.question && ['', s.who].includes(t.assignee))
        : [];
      return print(free, () => free.map(line).join('\n') || 'Сейчас брать нечего');
    }
    case 'list': {
      const find = (o.find ?? '').toLowerCase();
      if (o.col && !COLUMNS[o.col]) throw new Refusal(`Колонки: ${Object.keys(COLUMNS).join(', ')}`);
      const hits = s.state().tasks.filter((t: any) =>
        (o.col ? t.col === o.col : t.col !== 'dropped') && `${t.title} ${t.body} ${t.tags}`.toLowerCase().includes(find));
      return print(hits, () => columns(hits, Object.keys(COLUMNS)) || 'Ничего не нашлось');
    }
    case 'show': {
      const { tasks, deps, milestones } = s.state();
      const t = tasks.find((x: any) => x.id === s.task(id(a)).id);
      const past = s.history(t.id);
      const holds = deps.filter((d: any) => d.blocker === t.id).map((d: any) => `#${d.blocked}`);
      return print({ ...t, holds, history: past }, () => [
        `${line(t)}\n${COLUMNS[t.col]}${t.author ? `, идея: ${t.author}` : ''}`,
        t.milestone_id && `Веха: ${milestones.find((m: any) => m.id === t.milestone_id).name}`,
        holds.length && `Держит: ${holds.join(', ')}`, t.body && `\n${t.body}`,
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
      if (waits.length) console.log(`Осторожно, ещё не готово: ${waits.map(x => `#${x}`).join(', ')}`);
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
        return print(r, () => `Готово ${r.done}, осталось ${r.left}, внезапных ${r.surprise}, ушло примерно ${hours(r.spent)}`);
      } else throw new Refusal('sprint start, finish или edit');
      return console.log(`${s.sprint().name}: ${s.sprint().state === 'plan' ? 'собираем' : 'идёт'}`);
    }
    case 'milestone': {
      if (a === 'add') return console.log(`Веха ${s.milestoneAdd(pick({ name: b, kind: o.kind, goal: o.goal }))}`);
      if (a === 'done') s.milestoneDone(id(b));
      else if (a === 'delete') s.milestoneDelete(id(b));
      else throw new Refusal('milestone add, done или delete');
      return console.log('Готово');
    }
    case 'milestones': {
      const { milestones } = s.state();
      return print(milestones, () => milestones.map((m: any) =>
        `${m.id}. ${m.name} (${MARKS[m.kind]}): ${m.done_at ? 'закрыта' : `${m.done} из ${m.total}`}`).join('\n') || 'Вех нет');
    }
    default: throw new Refusal(`Команды ${cmd} нет, смотри help`);
  }
}

try {
  if (o.help || cmd === 'help') console.log(HELP);
  else if (cmd === 'serve') (await import('./src/server.ts')).serve(!!o.open);
  else if (cmd === 'projects') print(projects(), () => projects().map(p => `${p.key}: ${p.name}, ${p.dir}`).join('\n'));
  else if (cmd === 'init') {
    const p = register(process.cwd(), o.key ?? '', o.name);
    console.log(`Доска ${p.key} готова: ${p.dir}`);
  } else {
    const s = open(find(o.project), o.who ?? process.env.LVPM_WHO ?? 'Вики');
    try { run(s); } finally { s.close(); }
  }
} catch (e) {
  if (!(e instanceof Refusal)) throw e;
  console.error(`Нельзя: ${e.message}`);
  process.exitCode = 1;
}
