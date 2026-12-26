// Checks the rules: node --test (from the LightVPM folder). Real boards and settings are not touched.
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.LVPM_SETTINGS = join(tmpdir(), 'lvpm-no-such-settings.json');
delete process.env.LVPM_WHO;
delete process.env.LVPM_PROJECT;
const { activeHours } = await import('../src/activity.ts');
const { Refusal, Store } = await import('../src/store.ts');

let dir: string;
let s: InstanceType<typeof Store>;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lvpm-'));
  s = new Store(join(dir, '.lightvpm', 'board.db'), 'captain', () => 1.5);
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

/** The real command line with its own list of projects. */
function cli(args: string[], { cwd = dir, settings = {} } = {}): Promise<{ code: number; out: string }> {
  const file = join(dir, 'settings.json');
  writeFileSync(file, JSON.stringify(settings));
  const env = { ...process.env, LVPM_SETTINGS: file, LVPM_PROJECTS: join(dir, 'projects.json') };
  return new Promise(done => {
    execFile(process.execPath, [join(import.meta.dirname, '..', 'lvpm.ts'), ...args], { env, cwd },
      (e, stdout, stderr) => done({ code: e ? Number(e.code) : 0, out: stdout + stderr }));
  });
}

test('new goes on top, a dragged card stays where it was dropped', () => {
  const [a, b, c] = ['a', 'b', 'c'].map(t => s.add(t));
  assert.deepEqual(col('backlog'), ['c', 'b', 'a']);
  s.move(c, 'backlog', { before: a });
  assert.deepEqual(col('backlog'), ['b', 'c', 'a']);
  s.move(b, 'backlog', { after: a });
  assert.deepEqual(col('backlog'), ['c', 'a', 'b']);
});

test('an empty sprint cannot start, no work before the start', () => {
  refuse(() => s.sprintStart());
  const a = s.add('a');
  refuse(() => s.move(a, 'doing'));
});

test('unplanned and returned', () => {
  const [plan] = started('planned');
  const x = s.add('unplanned');
  s.move(x, 'todo');
  assert.equal(get(x).surprise, 1);
  assert.equal(get(plan).surprise, 0);
  s.move(x, 'backlog');
  assert.deepEqual([get(x).surprise, get(x).bounced, get(x).sprint_id], [0, 1, null]);
});

test('end of a sprint: into the backlog or into the next one', () => {
  const [a, b] = started('a', 'b');
  s.move(a, 'done');
  assert.equal(s.sprintFinish().done, 1);
  assert.deepEqual([col('backlog'), s.sprint().state], [['b'], 'plan']);
  s.move(b, 'todo');
  s.sprintStart();
  s.sprintFinish('next');
  assert.equal(get(b).sprint_id, s.sprint().id);
  assert.equal(get(a).col, 'done');
  assert.equal(readdirSync(join(dir, '.lightvpm', 'board-backup')).length, 1);
});

test('done between sprints belongs to no sprint', () => {
  const a = s.add('a');
  s.move(a, 'done');
  assert.equal(get(a).sprint_id, null);
});

test('links cannot form a loop', () => {
  const [a, b, c] = ['a', 'b', 'c'].map(t => s.add(t));
  s.block(a, b);
  s.block(b, c);
  refuse(() => s.block(c, a));
  refuse(() => s.block(a, a));
});

test('a taken or a waiting task cannot be taken', () => {
  const [a, b] = started('a', 'b');
  s.block(a, b);
  refuse(() => s.take(b));
  s.take(a);
  s.who = 'crew-1';
  refuse(() => s.take(a));
  s.who = 'captain';
  s.move(a, 'done');
  s.who = 'crew-1';
  s.take(b);
  assert.equal(get(b).assignee, 'crew-1');
});

test('crew brings a task to review but does not accept it', () => {
  const [a] = started('a');
  s.who = 'crew-1';
  s.take(a);
  s.move(a, 'review');
  refuse(() => s.move(a, 'done'));
  refuse(() => s.sprintFinish());
});

test('the captain calls to a demo, the owner decides', () => {
  const [a, b] = started('a', 'b');
  s.who = 'crew-1';
  refuse(() => s.demo(a, 'look'));
  s.who = 'captain';
  refuse(() => s.demo(a, ' '));
  assert.equal(get(a).col, 'todo'); // did not say what to look at: the card went nowhere
  s.demo(a, 'is it too fast?');
  assert.deepEqual([get(a).col, get(a).question], ['demo', 'is it too fast?']);
  s.who = 'owner';
  s.answer(a, 'yes');
  s.move(a, 'done');
  s.ask(b, 'red or blue?');
  s.move(b, 'demo');
  s.move(b, 'doing');
  assert.equal(get(b).question, '');
});

test('one of six processes gets the task', async () => {
  const [a] = started('a');
  writeFileSync(join(dir, 'projects.json'), JSON.stringify([{ key: 't', name: 't', dir }]));
  const all = await Promise.all([1, 2, 3, 4, 5, 6].map(n => cli(['take', String(a), '--project', 't', '--who', `crew-${n}`])));
  assert.deepEqual(all.map(r => r.code).sort(), [0, 1, 1, 1, 1, 1]);
  assert.match(get(a).assignee, /^crew-\d$/);
});

test('time adds up while a task is in Doing', () => {
  const [a] = started('a');
  s.take(a);
  s.move(a, 'review');
  s.move(a, 'doing');
  s.move(a, 'review');
  assert.equal(get(a).spent, 3);
});

test('long pauses do not count', () => {
  const min = 60_000;
  const marks = [5, 10, 15, 600, 605].map(m => m * min);
  assert.equal(activeHours(marks, 0, 610 * min), 25 / 60);
  assert.equal(activeHours([], 0, 6000 * min), 2);
});

test('estimate: own, from similar tasks, unknown', () => {
  for (const spent of [1, 3, 8]) s.move(s.add('finished', { tags: 'sound', spent }), 'done');
  const a = s.add('a', { tags: 'Sound, steps' });
  assert.deepEqual(get(a).est, { hours: 3, low: 1, high: 8, from: 'similar' });
  assert.equal(get(s.add('b')).est.from, 'none');
  s.edit(a, { hours: '2,5' });
  assert.equal(get(a).est.hours, 2.5);
});

test('the gantt follows the chain, finished tasks hold nobody', () => {
  const m = s.milestoneAdd({ name: 'milestone' });
  const a = s.add('a', { hours: 3, milestone_id: m });
  const b = s.add('b', { hours: 2, milestone_id: m });
  const c = s.add('c', { milestone_id: m });
  s.block(a, b);
  assert.deepEqual([get(b).from, get(b).to], [3, 5]);
  const { hours, unknown, longest } = s.state().milestones[0];
  assert.deepEqual([hours, unknown, longest], [5, 1, 5]);
  s.block(b, c);
  assert.deepEqual([get(c).to, s.state().milestones[0].longest], [6, 5]); // drawn as an hour, not counted in the sum
  s.move(a, 'done');
  assert.equal(get(b).from, 0);
});

test('a question stays until answered', () => {
  const a = s.add('a');
  s.ask(a, 'red or blue?');
  assert.ok(get(a).question);
  s.answer(a, 'blue');
  assert.equal(get(a).question, '');
  assert.equal(s.history(a)[0].text, 'blue');
});

test('a failed change changes nothing', () => {
  const a = s.add('a');
  refuse(() => s.edit(a, { title: 'b', hours: -1 }));
  refuse(() => s.add('c', { kind: 'nonsense' }));
  assert.deepEqual(col('backlog'), ['a']);
});

test('milestones can be moved', () => {
  const [a, b] = ['a', 'b'].map(name => s.milestoneAdd({ name }));
  s.milestoneShift(b, -1);
  assert.deepEqual(s.state().milestones.map((m: any) => m.id), [b, a]);
  s.milestoneShift(b, -1);
  assert.deepEqual(s.state().milestones.map((m: any) => m.id), [b, a]);
});

test('a change that bypasses the commands cannot break the columns', () => {
  const a = s.add('a');
  assert.throws(() => s.run(`UPDATE task SET col = 'doing' WHERE id = ?`, a));
});

test('init: the board hides itself from git and is found from inside the project', async () => {
  const app = join(dir, 'app');
  mkdirSync(join(app, 'src'), { recursive: true });
  assert.equal((await cli(['init', '--key', 'app', '--name', 'My app'], { cwd: app })).code, 0);
  assert.equal(readFileSync(join(app, '.lightvpm', '.gitignore'), 'utf8'), '*\n');
  assert.match((await cli(['add', 'first'], { cwd: join(app, 'src') })).out, /#1 first/);
  // Again with another place for the board: the name stays, the folder is still one project.
  await cli(['init', '--key', 'app', '--board', 'notes/tasks.db'], { cwd: app });
  const [project, ...others] = JSON.parse(readFileSync(join(dir, 'projects.json'), 'utf8'));
  assert.deepEqual([project.name, project.board, others.length], ['My app', 'notes/tasks.db', 0]);
  assert.ok(existsSync(join(app, 'notes', 'tasks.db')));
  assert.ok(!existsSync(join(app, 'notes', '.gitignore')));
});

test('names and language come from settings.json', async () => {
  const [a] = started('a');
  writeFileSync(join(dir, 'projects.json'), JSON.stringify([{ key: 't', name: 't', dir }]));
  const settings = { lang: 'ru', captain: 'Ada', crew: 'bot' };
  await cli(['take', String(a), '--who', 'bot-1'], { settings });
  await cli(['review', String(a), '--who', 'bot-1'], { settings });
  const refused = await cli(['done', String(a), '--who', 'Bot-1'], { settings });
  assert.equal(refused.code, 1);
  assert.match(refused.out, /Нельзя/);
  assert.equal((await cli(['done', String(a)], { settings })).code, 0);
  assert.equal(s.history(a)[0].who, 'Ada');
});

test('all languages have the same texts', async () => {
  const shape = (x: any): any => (x && typeof x === 'object'
    ? Object.fromEntries(Object.keys(x).sort().map(k => [k, shape(x[k])])) : typeof x);
  const folder = join(import.meta.dirname, '..', 'lang');
  const [first, ...rest] = await Promise.all(readdirSync(folder).map(async f => shape((await import(`../lang/${f}`)).default)));
  for (const other of rest) assert.deepEqual(other, first);
});

test('the page and the code ask only for texts that exist', async () => {
  const root = join(import.meta.dirname, '..');
  const { default: T } = await import('../lang/en.js');
  const read = (file: string) => readFileSync(join(root, file), 'utf8');
  const check = (file: string, asked: RegExp, texts: any) => {
    const names = [...read(file).matchAll(asked)].map(m => m[1]);
    assert.ok(names.length);
    assert.deepEqual(names.filter(n => !(n in texts)), [], file);
  };
  check('web/index.html', /{{(\w+)}}/g, { ...T.page, lang: '' });
  check('web/app.js', /\bW\.(\w+)/g, T.web);
  check('web/gantt.js', /\bW\.(\w+)/g, T.web);
  check('src/store.ts', /\bR\.(\w+)/g, T.rules);
  check('lvpm.ts', /\bC\.(\w+)/g, T.cli);
});
