// База LightVPM и все её правила. Доска и командная строка ходят только сюда.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export const COLUMNS: Record<string, string> = {
  backlog: 'Бэклог', todo: 'Взяли', doing: 'Делаем', review: 'Проверяем', demo: 'Демо', done: 'Готово', dropped: 'Не делаем',
};
export const KINDS: Record<string, string> = { idea: 'идея', task: 'дело', bug: 'проблема' };
export const MARKS: Record<string, string> = { milestone: 'веха', release: 'релиз' };
const WORK = ['todo', 'doing', 'review', 'demo'];
const KEEP_BACKUPS = 10;

// hours: прикидка руками, пусто значит «по похожим». spent: сколько примерно ушло. Всё в часах.
const TASK = `(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL CHECK(title <> ''),
  body TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'task' CHECK(kind IN ('idea', 'task', 'bug')),
  col TEXT NOT NULL DEFAULT 'backlog'
    CHECK(col IN ('backlog', 'todo', 'doing', 'review', 'demo', 'done', 'dropped')),
  sprint_id INTEGER REFERENCES sprint(id),
  milestone_id INTEGER REFERENCES milestone(id) ON DELETE SET NULL,
  author TEXT NOT NULL DEFAULT '',
  assignee TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  hours REAL CHECK(hours > 0),
  spent REAL NOT NULL DEFAULT 0 CHECK(spent >= 0),
  rank REAL NOT NULL DEFAULT 0,
  question TEXT NOT NULL DEFAULT '',
  surprise INTEGER NOT NULL DEFAULT 0,
  bounced INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  doing_since TEXT,
  done_at TEXT,
  CHECK(col NOT IN ('backlog', 'dropped') OR sprint_id IS NULL),
  CHECK(col NOT IN ('todo', 'doing', 'review', 'demo') OR sprint_id IS NOT NULL)
)`;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sprint(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL CHECK(name <> ''),
  goal TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'plan' CHECK(state IN ('plan', 'active', 'done')),
  started_at TEXT,
  finished_at TEXT,
  report TEXT NOT NULL DEFAULT '{}'
);
-- Живой спринт всегда один: либо собираем, либо идёт.
CREATE UNIQUE INDEX IF NOT EXISTS one_live_sprint ON sprint((state <> 'done')) WHERE state <> 'done';

CREATE TABLE IF NOT EXISTS milestone(
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'milestone' CHECK(kind IN ('milestone', 'release')),
  name TEXT NOT NULL CHECK(name <> ''),
  goal TEXT NOT NULL DEFAULT '',
  rank REAL NOT NULL DEFAULT 0,
  done_at TEXT
);

CREATE TABLE IF NOT EXISTS task${TASK};

CREATE TABLE IF NOT EXISTS dep(
  blocker INTEGER NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  blocked INTEGER NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  PRIMARY KEY(blocker, blocked),
  CHECK(blocker <> blocked)
);

CREATE TABLE IF NOT EXISTS log(
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  who TEXT NOT NULL,
  task_id INTEGER REFERENCES task(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'change' CHECK(kind IN ('change', 'note', 'question', 'answer')),
  text TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS log_by_task ON log(task_id);
`;

/** Так нельзя, и текст объясняет почему. */
export class Refusal extends Error {}

type Row = Record<string, any>;
type Spot = { before?: number | null; after?: number | null };
export type Estimate = { hours: number; low: number; high: number; from: 'hand' | 'similar' | 'none' };

const now = () => new Date().toISOString();
const round = (n: number) => Math.round(n * 100) / 100;
const tagsOf = (t: Row): string[] => (t.tags ? t.tags.split(', ') : []);

/** Прикидка: своя, иначе по готовым задачам с общей меткой, иначе честное «не знаю». */
export function estimate(t: Row, finished: Row[]): Estimate {
  if (t.hours) return { hours: t.hours, low: t.hours, high: t.hours, from: 'hand' };
  const mine = tagsOf(t);
  const seen = finished
    .filter(d => d.id !== t.id && d.spent > 0 && tagsOf(d).some(x => mine.includes(x)))
    .map(d => d.spent as number)
    .sort((a, b) => a - b);
  if (seen.length < 2) return { hours: 1, low: 0, high: 0, from: 'none' };
  const at = (q: number) => seen[Math.round((seen.length - 1) * q)];
  // Пока примеров мало, показываем весь разброс, потом крайности отбрасываем.
  const [low, high] = seen.length < 5 ? [at(0), at(1)] : [at(0.25), at(0.75)];
  return { hours: at(0.5), low, high, from: 'similar' };
}

/** Что после чего, в часах от «сейчас». Готовое уже никого не держит. blank: за сколько считать задачу без оценки. */
export function chain(tasks: Row[], deps: Row[], blank = 1): Map<number, { from: number; to: number }> {
  const open = new Map(tasks.filter(t => t.col !== 'done' && t.col !== 'dropped').map(t => [t.id, t]));
  const plan = new Map<number, { from: number; to: number }>();
  const visiting = new Set<number>();
  const place = (id: number): number => {
    if (plan.has(id)) return plan.get(id)!.to;
    visiting.add(id);
    let from = 0;
    for (const d of deps)
      if (d.blocked === id && open.has(d.blocker) && !visiting.has(d.blocker)) from = Math.max(from, place(d.blocker));
    visiting.delete(id);
    const { est } = open.get(id)!;
    plan.set(id, { from, to: from + (est.from === 'none' ? blank : est.hours) });
    return plan.get(id)!.to;
  };
  for (const id of open.keys()) place(id);
  return plan;
}

export class Store {
  path: string;
  who: string;
  db: DatabaseSync;
  worked: (fromIso: string) => number;
  depth = 0;

  constructor(path: string, who = 'Вики', worked: (fromIso: string) => number = () => 0) {
    this.path = path;
    this.who = who;
    this.worked = worked;
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path, { timeout: 10_000 });
    if (!this.one(`SELECT 1 FROM sqlite_master WHERE name = 'log_by_task'`)) this.db.exec(SCHEMA);
    this.addDemo();
    if (!this.sprint()) this.write(() => { if (!this.sprint()) this.newSprint(); });
  }

  /** Старые доски колонки «Демо» не знают, а проверку в таблице SQLite меняет только пересборкой. Копия рядом, before-demo.db. */
  private addDemo() {
    const old = () => !this.one(`SELECT sql FROM sqlite_master WHERE name = 'task'`)!.sql.includes(`'demo'`);
    if (!old()) return;
    // Иначе вместе со старой таблицей пропадут связи и история
    this.db.exec('PRAGMA foreign_keys = OFF');
    try {
      const folder = join(dirname(this.path), 'board-backup');
      mkdirSync(folder, { recursive: true });
      if (!existsSync(join(folder, 'before-demo.db'))) this.run('VACUUM INTO ?', join(folder, 'before-demo.db'));
      this.write(() => {
        if (!old()) return; // успел соседний процесс
        this.db.exec(`CREATE TABLE task_new${TASK}; INSERT INTO task_new SELECT * FROM task; DROP TABLE task;
          ALTER TABLE task_new RENAME TO task;`);
        if (this.one('PRAGMA foreign_key_check')) throw new Error('Колонка «Демо» не добавилась: порвались связи');
      });
    } finally {
      this.db.exec('PRAGMA foreign_keys = ON');
    }
  }

  close() { this.db.close(); }

  // Мелочи

  all(sql: string, ...args: any[]): Row[] { return this.db.prepare(sql).all(...args).map(r => ({ ...r })); }
  one(sql: string, ...args: any[]): Row | undefined { return this.db.prepare(sql).get(...args) as Row | undefined; }
  run(sql: string, ...args: any[]) { return this.db.prepare(sql).run(...args); }

  /** Правка целиком или никак. Вложенные живут в одной общей. */
  write<T>(work: () => T): T {
    if (this.depth === 0) this.db.exec('BEGIN IMMEDIATE');
    this.depth++;
    try {
      const result = work();
      if (--this.depth === 0) this.db.exec('COMMIT');
      return result;
    } catch (e) {
      if (this.depth > 0) this.depth--;
      if (this.depth === 0 && this.db.isTransaction) this.db.exec('ROLLBACK');
      throw e;
    }
  }

  private set(table: string, id: number, fields: Row) {
    const names = Object.keys(fields);
    if (names.length)
      this.run(`UPDATE ${table} SET ${names.map(n => `${n} = ?`).join(', ')} WHERE id = ?`, ...Object.values(fields), id);
  }

  private log(text: string, taskId: number | null = null, kind = 'change') {
    this.run('INSERT INTO log(at, who, task_id, kind, text) VALUES(?, ?, ?, ?, ?)', now(), this.who, taskId, kind, text);
    if (taskId) this.set('task', taskId, { updated_at: now() });
  }

  private crewOnly(what: string) {
    if (/^мини/i.test(this.who)) throw new Refusal(`${what} может только автор или капитан`);
  }

  task(id: number): Row {
    const t = this.one('SELECT * FROM task WHERE id = ?', Number(id));
    if (!t) throw new Refusal(`Задачи #${id} нет`);
    return t;
  }

  milestone(id: number): Row {
    const m = this.one('SELECT * FROM milestone WHERE id = ?', Number(id));
    if (!m) throw new Refusal(`Вехи ${id} нет`);
    return m;
  }

  sprint(): Row { return this.one(`SELECT * FROM sprint WHERE state <> 'done'`) as Row; }

  private newSprint(): Row {
    const n = this.one('SELECT count(*) AS n FROM sprint')!.n + 1;
    this.run('INSERT INTO sprint(name) VALUES(?)', `Спринт ${n}`);
    return this.sprint();
  }

  waits(id: number): Row[] {
    return this.all(
      `SELECT t.id, t.title FROM dep JOIN task t ON t.id = dep.blocker
       WHERE dep.blocked = ? AND t.col NOT IN ('done', 'dropped') ORDER BY t.id`, Number(id));
  }

  /** Поставить задачу на место в её колонке. */
  private place(id: number, spot: Spot = {}, top = false) {
    const t = this.task(id);
    const ids = this.all('SELECT id FROM task WHERE col = ? AND sprint_id IS ? AND id <> ? ORDER BY rank, id',
      t.col, t.sprint_id, t.id).map(r => r.id);
    let at = top ? 0 : ids.length;
    if (spot.before && ids.includes(Number(spot.before))) at = ids.indexOf(Number(spot.before));
    else if (spot.after && ids.includes(Number(spot.after))) at = ids.indexOf(Number(spot.after)) + 1;
    ids.splice(at, 0, t.id);
    const put = this.db.prepare('UPDATE task SET rank = ?1 WHERE id = ?2 AND rank <> ?1');
    ids.forEach((x, n) => put.run(n + 1, x));
  }

  // Задачи

  add(title: string, fields: Row = {}, top = true): number {
    title = String(title ?? '').trim();
    if (!title) throw new Refusal('У задачи должно быть название');
    return this.write(() => {
      const id = Number(this.run('INSERT INTO task(title, author, created_at, updated_at) VALUES(?, ?, ?, ?)',
        title, this.who, now(), now()).lastInsertRowid);
      this.fill(id, fields);
      this.log('новая задача', id);
      this.place(id, {}, top);
      return id;
    });
  }

  /** Проверить поля и записать те, что изменились. */
  private fill(id: number, fields: Row): Row {
    const allowed = ['title', 'body', 'kind', 'author', 'assignee', 'tags', 'hours', 'spent', 'milestone_id'];
    const t = this.task(id);
    const changed: Row = {};
    for (let [name, value] of Object.entries(fields)) {
      if (!allowed.includes(name)) throw new Refusal(`Поле ${name} не правят`);
      if (name === 'hours' || name === 'spent') {
        const empty = value === null || value === '' || value === undefined;
        value = empty ? (name === 'hours' ? null : 0) : round(Number(String(value).replace(',', '.')));
        if (!empty && !(value >= 0 && value <= 1000)) throw new Refusal('Часы это число от 0 до 1000');
        if (name === 'hours' && value === 0) value = null;
      } else if (name === 'milestone_id') {
        value = value ? Number(value) : null;
        if (value) this.milestone(value);
      } else {
        value = String(value ?? '').trim();
        if (name === 'kind' && !KINDS[value]) throw new Refusal(`Вид бывает ${Object.keys(KINDS).join(', ')}`);
        if (name === 'title' && !value) throw new Refusal('У задачи должно быть название');
        if (name === 'tags')
          value = [...new Set(value.split(',').map((x: string) => x.trim().toLowerCase()).filter(Boolean))].join(', ');
      }
      if (t[name] !== value) changed[name] = value;
    }
    this.set('task', id, changed);
    return changed;
  }

  edit(id: number, fields: Row) {
    const names: Row = {
      title: 'название', body: 'описание', kind: 'вид', author: 'чья идея', assignee: 'кто делает', tags: 'метки',
      hours: 'прикидка, ч', spent: 'ушло, ч', milestone_id: 'веха',
    };
    this.write(() => {
      const changed = this.fill(Number(id), fields);
      const text = Object.entries(changed).map(([name, value]) => {
        if (name === 'body') return 'описание';
        if (name === 'milestone_id' && value) value = this.milestone(value).name;
        if (name === 'kind') value = KINDS[value];
        return `${names[name]}: ${value || 'пусто'}`;
      });
      if (text.length) this.log(text.join('; '), Number(id));
    });
  }

  /** Возвращает номера незаконченных задач, которых эта ждала: не запрет, а повод предупредить. */
  move(id: number, col: string, spot: Spot = {}): number[] {
    if (!COLUMNS[col]) throw new Refusal(`Колонки бывают ${Object.keys(COLUMNS).join(', ')}`);
    if (col === 'done') this.crewOnly('Принимать в «Готово»');
    if (col === 'demo') this.crewOnly('Звать автора на демо');
    return this.write(() => {
      const t = this.task(id);
      const live = this.sprint();
      const planning = live.state === 'plan';
      if (planning && WORK.includes(col) && col !== 'todo')
        throw new Refusal('Спринт ещё не начат, задачу можно только взять в него');
      const f: Row = { col };
      if (col === 'backlog' || col === 'dropped') {
        f.sprint_id = null;
        f.surprise = 0;
        if (WORK.includes(t.col)) {
          f.assignee = '';
          if (col === 'backlog' && !planning) f.bounced = t.bounced + 1;
        }
      } else if (col === 'done' && (planning || t.col === 'done')) {
        // Сделали между спринтами или просто переставили среди готовых: чужой спринт не присваиваем.
        f.sprint_id = t.col === 'done' ? t.sprint_id : null;
      } else {
        f.sprint_id = live.id;
        if (!planning && t.sprint_id !== live.id) f.surprise = 1;
      }
      if (t.col === 'doing' && col !== 'doing' && t.doing_since) f.spent = round(t.spent + this.worked(t.doing_since));
      f.doing_since = col === 'doing' ? t.doing_since ?? now() : null;
      f.done_at = col === 'done' ? t.done_at ?? now() : null;
      if (t.col === 'demo' && col !== 'demo') f.question = ''; // показ закончен, больше не зовём
      this.set('task', t.id, f);
      this.place(t.id, spot, col === 'backlog');
      if (t.col !== col) this.log(`${COLUMNS[t.col]} → ${COLUMNS[col]}`, t.id);
      return ['doing', 'review', 'demo', 'done'].includes(col) ? this.waits(t.id).map(b => b.id) : [];
    });
  }

  /** Взять в работу. Двое одну задачу не возьмут: проверка и запись в одной правке. */
  take(id: number, force = false) {
    this.write(() => {
      const t = this.task(id);
      if (t.col === 'doing' && t.assignee === this.who) return;
      if (t.col !== 'todo' && !(force && WORK.includes(t.col)))
        throw new Refusal(`#${t.id} сейчас в колонке «${COLUMNS[t.col]}», берут только из «Взяли»`);
      if (t.assignee && t.assignee !== this.who && !force) throw new Refusal(`#${t.id} уже за ${t.assignee}`);
      const waits = this.waits(t.id);
      if (waits.length && !force) throw new Refusal(`#${t.id} ждёт: ${waits.map(b => `#${b.id} ${b.title}`).join(', ')}`);
      this.edit(t.id, { assignee: this.who });
      this.move(t.id, 'doing');
    });
  }

  note(id: number, text: string, kind = 'note') {
    text = String(text ?? '').trim();
    if (!text) throw new Refusal('Пустую заметку не пишем');
    this.write(() => { this.task(id); this.log(text, Number(id), kind); });
  }

  /** Вопрос автору: висит на карточке, пока не ответят. */
  ask(id: number, text: string) {
    this.write(() => { this.note(id, text, 'question'); this.set('task', Number(id), { question: text.trim() }); });
  }

  /** Позвать автора посмотреть. text: куда глядеть и в чём сомнение. */
  demo(id: number, text: string): number[] {
    return this.write(() => { const waits = this.move(id, 'demo'); this.ask(id, text); return waits; });
  }

  answer(id: number, text: string) {
    this.write(() => {
      if (!this.task(id).question) throw new Refusal(`У #${id} вопроса нет`);
      this.note(id, text, 'answer');
      this.set('task', Number(id), { question: '' });
    });
  }

  /** blocked не начать, пока не готов blocker. */
  block(blocker: number, blocked: number) {
    blocker = Number(blocker);
    blocked = Number(blocked);
    this.write(() => {
      const a = this.task(blocker);
      this.task(blocked);
      if (blocker === blocked) throw new Refusal('Задача не может ждать саму себя');
      const loop = this.one(
        `WITH RECURSIVE up(id) AS (SELECT ? UNION SELECT dep.blocker FROM dep JOIN up ON dep.blocked = up.id)
         SELECT 1 FROM up WHERE id = ?`, blocker, blocked);
      if (loop) throw new Refusal(`Выйдет круг: #${blocker} уже ждёт #${blocked}`);
      if (this.run('INSERT OR IGNORE INTO dep VALUES(?, ?)', blocker, blocked).changes)
        this.log(`ждёт #${a.id} ${a.title}`, blocked);
    });
  }

  unblock(blocker: number, blocked: number) {
    this.write(() => {
      if (this.run('DELETE FROM dep WHERE blocker = ? AND blocked = ?', Number(blocker), Number(blocked)).changes)
        this.log(`больше не ждёт #${blocker}`, Number(blocked));
    });
  }

  history(id?: number, limit = 50): Row[] {
    if (id) return this.all('SELECT * FROM log WHERE task_id = ? ORDER BY id DESC LIMIT ?', Number(id), limit);
    return this.all(
      'SELECT log.*, task.title FROM log LEFT JOIN task ON task.id = task_id ORDER BY log.id DESC LIMIT ?', limit);
  }

  // Спринт

  sprintEdit(fields: Row) {
    const f: Row = {};
    for (const name of ['name', 'goal']) if (name in fields) f[name] = String(fields[name] ?? '').trim();
    if (f.name === '') throw new Refusal('У спринта должно быть название');
    this.write(() => this.set('sprint', this.sprint().id, f));
  }

  sprintStart() {
    this.crewOnly('Начать спринт');
    this.write(() => {
      const s = this.sprint();
      if (s.state === 'active') throw new Refusal(`«${s.name}» уже идёт`);
      if (!this.one('SELECT 1 FROM task WHERE sprint_id = ?', s.id)) throw new Refusal('В спринте пусто, сначала накидай задач');
      this.set('sprint', s.id, { state: 'active', started_at: now() });
      this.log(`начат спринт «${s.name}»`);
    });
  }

  /** rest: куда несделанное, backlog или next (в следующий спринт). */
  sprintFinish(rest = 'backlog'): Row {
    this.crewOnly('Закончить спринт');
    if (rest !== 'backlog' && rest !== 'next') throw new Refusal('Несделанное уходит в backlog или next');
    if (this.sprint().state !== 'active') throw new Refusal('Спринт ещё не начат');
    this.backup();
    return this.write(() => {
      const s = this.sprint();
      for (const t of this.all(`SELECT id, spent, doing_since FROM task WHERE sprint_id = ? AND col = 'doing'`, s.id))
        if (t.doing_since) this.set('task', t.id, { spent: round(t.spent + this.worked(t.doing_since)) });
      const tasks = this.all('SELECT * FROM task WHERE sprint_id = ? ORDER BY rank, id', s.id);
      const done = tasks.filter(t => t.col === 'done');
      const left = tasks.filter(t => t.col !== 'done');
      const report = {
        done: done.length, left: left.length, rest,
        surprise: tasks.filter(t => t.surprise).length,
        spent: round(tasks.reduce((sum, t) => sum + t.spent, 0)),
      };
      this.set('sprint', s.id, { state: 'done', finished_at: now(), report: JSON.stringify(report) });
      const fresh = this.newSprint();
      const next = rest === 'next';
      for (const t of left.reverse()) {
        this.set('task', t.id, {
          col: next ? 'todo' : 'backlog', sprint_id: next ? fresh.id : null, surprise: 0, doing_since: null,
          assignee: next ? t.assignee : '',
        });
        this.place(t.id, {}, true);
        this.log(`не успели в «${s.name}», ${next ? 'перешла в следующий' : 'вернулась в бэклог'}`, t.id);
      }
      this.log(`закончен спринт «${s.name}»: готово ${done.length}, осталось ${left.length}`);
      return report;
    });
  }

  // Вехи и релизы

  milestoneAdd(fields: Row): number {
    return this.write(() => {
      const last = this.one('SELECT coalesce(max(rank), 0) AS r FROM milestone')!.r;
      const id = Number(this.run(`INSERT INTO milestone(name, rank) VALUES('...', ?)`, last + 1).lastInsertRowid);
      this.milestoneEdit(id, { name: '', ...fields });
      const m = this.milestone(id);
      this.log(`${MARKS[m.kind]} «${m.name}»: заведено`);
      return id;
    });
  }

  milestoneEdit(id: number, fields: Row) {
    const f: Row = {};
    for (const name of ['name', 'goal', 'kind']) if (name in fields) f[name] = String(fields[name] ?? '').trim();
    if (f.name === '') throw new Refusal('Нужно название');
    if ('kind' in f && !MARKS[f.kind]) throw new Refusal('Бывает milestone или release');
    this.write(() => { this.milestone(id); this.set('milestone', Number(id), f); });
  }

  /** Подвинуть веху раньше (-1) или позже (+1). */
  milestoneShift(id: number, by: number) {
    this.write(() => {
      const ids = this.all('SELECT id FROM milestone ORDER BY done_at IS NOT NULL, rank, id').map(m => m.id);
      const at = ids.indexOf(this.milestone(id).id);
      ids.splice(Math.max(0, at + Math.sign(by)), 0, ...ids.splice(at, 1));
      ids.forEach((x, n) => this.set('milestone', x, { rank: n + 1 }));
    });
  }

  milestoneDone(id: number, done = true) {
    this.crewOnly('Закрыть веху');
    this.write(() => {
      const m = this.milestone(id);
      this.set('milestone', m.id, { done_at: done ? now() : null });
      this.log(`${MARKS[m.kind]} «${m.name}»: ${done ? 'готово' : 'снова в работе'}`);
    });
  }

  /** Задачи остаются, просто без вехи. */
  milestoneDelete(id: number) {
    this.crewOnly('Убрать веху');
    this.write(() => {
      const m = this.milestone(id);
      this.run('DELETE FROM milestone WHERE id = ?', m.id);
      this.log(`${MARKS[m.kind]} «${m.name}»: убрано`);
    });
  }

  // Всё разом

  state(): Row {
    const tasks = this.all('SELECT * FROM task ORDER BY rank, id');
    const deps = this.all('SELECT * FROM dep');
    const finished = tasks.filter(t => t.col === 'done');
    for (const t of tasks) t.est = estimate(t, finished);
    const plan = chain(tasks, deps);
    const sure = chain(tasks, deps, 0); // для цифр у вехи: заглушки часами не считаем
    const byId = new Map(tasks.map(t => [t.id, t]));
    for (const t of tasks) {
      t.waits = [];
      t.from = plan.get(t.id)?.from ?? null;
      t.to = plan.get(t.id)?.to ?? null;
    }
    for (const d of deps)
      if (!['done', 'dropped'].includes(byId.get(d.blocker)!.col)) byId.get(d.blocked)!.waits.push(d.blocker);
    const milestones = this.all('SELECT * FROM milestone ORDER BY done_at IS NOT NULL, rank, id');
    for (const m of milestones) {
      const mine = tasks.filter(t => t.milestone_id === m.id && t.col !== 'dropped');
      const open = mine.filter(t => t.col !== 'done');
      m.total = mine.length;
      m.done = mine.length - open.length;
      m.hours = round(open.reduce((sum, t) => sum + (t.est.from === 'none' ? 0 : t.est.hours), 0));
      m.unknown = open.filter(t => t.est.from === 'none').length;
      m.longest = round(Math.max(0, ...open.map(t => sure.get(t.id)!.to)));
    }
    const past = this.all(`SELECT * FROM sprint WHERE state = 'done' ORDER BY id DESC`)
      .map(s => ({ ...s, report: JSON.parse(s.report) }));
    const people = [...new Set(['автор', 'Вики', ...tasks.map(t => t.assignee).filter(Boolean)])].sort();
    return { tasks, deps, sprint: { ...this.sprint() }, past, milestones, people };
  }

  /** Копия базы за сегодня рядом, в board-backup/. Лишние старые убираем. */
  backup() {
    const folder = join(dirname(this.path), 'board-backup');
    mkdirSync(folder, { recursive: true });
    const stem = basename(this.path, '.db');
    const file = join(folder, `${stem}-${now().slice(0, 10)}.db`);
    if (existsSync(file)) rmSync(file);
    this.run('VACUUM INTO ?', file);
    const old = readdirSync(folder).filter(n => n.startsWith(`${stem}-`) && n.endsWith('.db')).sort();
    for (const n of old.slice(0, -KEEP_BACKUPS)) rmSync(join(folder, n));
  }
}
