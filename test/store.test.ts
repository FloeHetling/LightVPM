// Проверка правил: node --test (из корня LightVPM). Настоящие доски не трогает.
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activeHours } from '../src/activity.ts';
import { Refusal, Store } from '../src/store.ts';

let dir: string;
let s: Store;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lvpm-'));
  s = new Store(join(dir, '.agents', '.personal', 'board.db'), 'Вики', () => 1.5);
});
afterEach(() => {
  s.close();
  rmSync(dir, { recursive: true, force: true });
});

const col = (name: string) => s.state().tasks.filter((t: any) => t.col === name).map((t: any) => t.title);
const get = (id: number) => s.state().tasks.find((t: any) => t.id === id);
function started(...titles: string[]) {
  const ids = titles.map(t => s.add(t));
  ids.forEach(i => s.move(i, 'todo'));
  s.sprintStart();
  return ids;
}
const refuse = (work: () => unknown) => assert.throws(work, Refusal);

test('новое сверху, перетащенное стоит где бросили', () => {
  const [a, b, c] = ['a', 'b', 'c'].map(t => s.add(t));
  assert.deepEqual(col('backlog'), ['c', 'b', 'a']);
  s.move(c, 'backlog', { before: a });
  assert.deepEqual(col('backlog'), ['b', 'c', 'a']);
  s.move(b, 'backlog', { after: a });
  assert.deepEqual(col('backlog'), ['c', 'a', 'b']);
});

test('пустой спринт не начать, до начала не работать', () => {
  refuse(() => s.sprintStart());
  const a = s.add('a');
  refuse(() => s.move(a, 'doing'));
});

test('внезапная и вернувшаяся', () => {
  const [plan] = started('план');
  const x = s.add('внезапно');
  s.move(x, 'todo');
  assert.equal(get(x).surprise, 1);
  assert.equal(get(plan).surprise, 0);
  s.move(x, 'backlog');
  assert.deepEqual([get(x).surprise, get(x).bounced, get(x).sprint_id], [0, 1, null]);
});

test('конец спринта: в бэклог или в следующий', () => {
  const [a, b] = started('a', 'b');
  s.move(a, 'done');
  assert.equal(s.sprintFinish().done, 1);
  assert.deepEqual([col('backlog'), s.sprint().state], [['b'], 'plan']);
  s.move(b, 'todo');
  s.sprintStart();
  s.sprintFinish('next');
  assert.equal(get(b).sprint_id, s.sprint().id);
  assert.equal(get(a).col, 'done');
  assert.equal(readdirSync(join(dir, '.agents', '.personal', 'board-backup')).length, 1);
});

test('сделанное между спринтами ничьё', () => {
  const a = s.add('a');
  s.move(a, 'done');
  assert.equal(get(a).sprint_id, null);
});

test('круг из связей не собрать', () => {
  const [a, b, c] = ['a', 'b', 'c'].map(t => s.add(t));
  s.block(a, b);
  s.block(b, c);
  refuse(() => s.block(c, a));
  refuse(() => s.block(a, a));
});

test('занятое и ждущее не взять', () => {
  const [a, b] = started('a', 'b');
  s.block(a, b);
  refuse(() => s.take(b));
  s.take(a);
  s.who = 'мини-1';
  refuse(() => s.take(a));
  s.who = 'Вики';
  s.move(a, 'done');
  s.who = 'мини-1';
  s.take(b);
  assert.equal(get(b).assignee, 'мини-1');
});

test('мини доводит до проверки, но не принимает', () => {
  const [a] = started('a');
  s.who = 'мини-1';
  s.take(a);
  s.move(a, 'review');
  refuse(() => s.move(a, 'done'));
  refuse(() => s.sprintFinish());
});

test('на демо зовёт капитан, решает автор', () => {
  const [a, b] = started('a', 'b');
  s.who = 'мини-1';
  refuse(() => s.demo(a, 'глянь'));
  s.who = 'Вики';
  refuse(() => s.demo(a, ' '));
  assert.equal(get(a).col, 'todo'); // не сказал, на что смотреть: карточка никуда не ушла
  s.demo(a, 'не бегут ли они');
  assert.deepEqual([get(a).col, get(a).question], ['demo', 'не бегут ли они']);
  s.who = 'автор';
  s.answer(a, 'бегут');
  s.move(a, 'done');
  s.ask(b, 'красный или синий?');
  s.move(b, 'demo');
  s.move(b, 'doing');
  assert.equal(get(b).question, '');
});

test('старая доска узнаёт про «Демо» и ничего не теряет', () => {
  const [a, b] = started('a', 'b');
  s.block(a, b);
  const old = s.one(`SELECT sql FROM sqlite_master WHERE name = 'task'`)!.sql.replaceAll(`'demo', `, '').replaceAll(`, 'demo'`, '');
  s.db.exec(`PRAGMA foreign_keys = OFF; PRAGMA legacy_alter_table = ON; ALTER TABLE task RENAME TO fresh; ${old}; INSERT INTO task SELECT * FROM fresh; DROP TABLE fresh;`);
  assert.throws(() => s.run(`UPDATE task SET col = 'demo' WHERE id = ?`, a));
  const [state, log] = [JSON.stringify(s.state()), JSON.stringify(s.history())];
  s.close();
  s = new Store(s.path, 'Вики', () => 1.5);
  assert.equal(JSON.stringify(s.state()), state);
  assert.equal(JSON.stringify(s.history()), log);
  s.demo(a, 'глянь');
  assert.equal(s.add('c'), 3);
  assert.throws(() => s.run('INSERT INTO dep VALUES(1, 99)')); // связи снова под присмотром
  assert.ok(readdirSync(join(dir, '.agents', '.personal', 'board-backup')).includes('before-demo.db'));
});

test('из шести процессов задачу берёт один', async () => {
  const [a] = started('a');
  const list = join(dir, 'projects.json');
  writeFileSync(list, JSON.stringify([{ key: 't', name: 't', dir, sessions: '' }]));
  const codes = await Promise.all([1, 2, 3, 4, 5, 6].map(n => new Promise<number>(done => {
    execFile(process.execPath, [join(import.meta.dirname, '..', 'lvpm.ts'), 'take', String(a), '--project', 't', '--who', `мини-${n}`],
      { env: { ...process.env, LVPM_PROJECTS: list } }, e => done(e ? Number(e.code) : 0));
  })));
  assert.deepEqual(codes.sort(), [0, 1, 1, 1, 1, 1]);
  assert.match(get(a).assignee, /^мини-\d$/);
});

test('время копится, пока делаем', () => {
  const [a] = started('a');
  s.take(a);
  s.move(a, 'review');
  s.move(a, 'doing');
  s.move(a, 'review');
  assert.equal(get(a).spent, 3);
});

test('длинные паузы не считаются', () => {
  const min = 60_000;
  const marks = [5, 10, 15, 600, 605].map(m => m * min);
  assert.equal(activeHours(marks, 0, 610 * min), 25 / 60);
  assert.equal(activeHours([], 0, 6000 * min), 2);
});

test('прикидка: своя, по похожим, не знаю', () => {
  const [x, y, z] = [1, 3, 8].map(h => {
    const i = s.add('готово', { tags: 'звук', spent: h });
    s.move(i, 'done');
    return i;
  });
  const a = s.add('a', { tags: 'Звук, шаги' });
  assert.deepEqual(get(a).est, { hours: 3, low: 1, high: 8, from: 'similar' });
  assert.equal(get(s.add('b')).est.from, 'none');
  s.edit(a, { hours: '2,5' });
  assert.equal(get(a).est.hours, 2.5);
  assert.ok(x && y && z);
});

test('гант идёт по цепочке, готовое не держит', () => {
  const m = s.milestoneAdd({ name: 'веха' });
  const a = s.add('a', { hours: 3, milestone_id: m });
  const b = s.add('b', { hours: 2, milestone_id: m });
  const c = s.add('c', { milestone_id: m });
  s.block(a, b);
  assert.deepEqual([get(b).from, get(b).to], [3, 5]);
  const { hours, unknown, longest } = s.state().milestones[0];
  assert.deepEqual([hours, unknown, longest], [5, 1, 5]);
  s.block(b, c);
  assert.deepEqual([get(c).to, s.state().milestones[0].longest], [6, 5]); // без оценки рисуем час, но в сумму не берём
  s.move(a, 'done');
  assert.equal(get(b).from, 0);
  assert.ok(c);
});

test('вопрос висит до ответа', () => {
  const a = s.add('a');
  s.ask(a, 'красный или синий?');
  assert.ok(get(a).question);
  s.answer(a, 'синий');
  assert.equal(get(a).question, '');
  assert.equal(s.history(a)[0].text, 'синий');
});

test('неудачная правка не меняет ничего', () => {
  const a = s.add('a');
  refuse(() => s.edit(a, { title: 'b', hours: -1 }));
  refuse(() => s.add('c', { kind: 'чепуха' }));
  assert.deepEqual(col('backlog'), ['a']);
});

test('вехи двигаются', () => {
  const [a, b] = ['a', 'b'].map(name => s.milestoneAdd({ name }));
  s.milestoneShift(b, -1);
  assert.deepEqual(s.state().milestones.map((m: any) => m.id), [b, a]);
  s.milestoneShift(b, -1);
  assert.deepEqual(s.state().milestones.map((m: any) => m.id), [b, a]);
});

test('правка мимо команд колонки не сломает', () => {
  const a = s.add('a');
  assert.throws(() => s.run(`UPDATE task SET col = 'doing' WHERE id = ?`, a));
});
