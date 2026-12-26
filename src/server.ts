// Доска в браузере. Слушает только эту машину.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { exec } from 'node:child_process';
import { join } from 'node:path';
import { boardFile, find, open, projects } from './projects.ts';
import { Refusal, Store } from './store.ts';

export const PORT = Number(process.env.LVPM_PORT ?? 8425);
const WEB = join(import.meta.dirname, '..', 'web');
const FILES: Record<string, string> = {
  '/': 'index.html', '/style.css': 'style.css', '/app.js': 'app.js', '/drag.js': 'drag.js', '/gantt.js': 'gantt.js',
};
const TYPES: Record<string, string> = { html: 'text/html', css: 'text/css', js: 'text/javascript' };

type Args = Record<string, any>;
const COMMANDS: Record<string, (s: Store, a: Args) => unknown> = {
  add: (s, a) => s.add(a.title, a.fields),
  edit: (s, a) => s.edit(a.id, a.fields),
  move: (s, a) => s.move(a.id, a.col, a),
  note: (s, a) => s.note(a.id, a.text),
  answer: (s, a) => s.answer(a.id, a.text),
  block: (s, a) => s.block(a.blocker, a.blocked),
  unblock: (s, a) => s.unblock(a.blocker, a.blocked),
  sprintEdit: (s, a) => s.sprintEdit(a.fields),
  sprintStart: s => s.sprintStart(),
  sprintFinish: (s, a) => s.sprintFinish(a.rest),
  milestoneAdd: (s, a) => s.milestoneAdd(a.fields),
  milestoneEdit: (s, a) => s.milestoneEdit(a.id, a.fields),
  milestoneShift: (s, a) => s.milestoneShift(a.id, a.by),
  milestoneDone: (s, a) => s.milestoneDone(a.id, a.done),
  milestoneDelete: (s, a) => s.milestoneDelete(a.id),
};

// Второе соединение ничего не пишет: по нему видно любую чужую правку, даже сделанную мимо наших команд.
const boards = new Map<string, { store: Store; watch: DatabaseSync }>();
const boot = Date.now();

function board(key: string) {
  let b = boards.get(key);
  if (!b) {
    const project = find(key);
    const store = open(project, 'автор');
    store.backup();
    b = { store, watch: new DatabaseSync(boardFile(project), { readOnly: true }) };
    boards.set(key, b);
  }
  return b;
}

const rev = (key: string) => `${boot}-${(board(key).watch.prepare('PRAGMA data_version').get() as any).data_version}`;

// Отметку берём до чтения: правка, влетевшая между ними, вызовет лишнее обновление, а не потеряется.
function state(key: string) {
  const mark = rev(key);
  return { ...board(key).store.state(), rev: mark, project: key };
}

async function body(req: IncomingMessage): Promise<any> {
  let text = '';
  for await (const chunk of req.setEncoding('utf8')) {
    text += chunk;
    if (text.length > 1_000_000) throw new Refusal('Слишком много текста');
  }
  return JSON.parse(text);
}

async function answer(req: IncomingMessage, res: ServerResponse) {
  const send = (code: number, data: unknown) =>
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      .end(JSON.stringify(data));
  // Чужой сайт, открытый в том же браузере, не должен дотянуться до доски.
  const hosts = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
  const origin = req.headers.origin;
  if (!hosts.includes(req.headers.host ?? '') || (origin && !hosts.some(h => origin === `http://${h}`)))
    return send(403, { error: 'Чужим нельзя' });
  const url = new URL(req.url ?? '/', `http://${hosts[0]}`);
  const key = url.searchParams.get('p') ?? '';
  try {
    if (req.method === 'POST' && url.pathname === '/api/do') {
      if (!req.headers['content-type']?.startsWith('application/json')) return send(415, { error: 'Нужен JSON' });
      const { cmd, args } = await body(req);
      if (!Object.hasOwn(COMMANDS, cmd)) throw new Refusal(`Команды ${cmd} нет`);
      const result = COMMANDS[cmd](board(key).store, args ?? {});
      return send(200, { result: result ?? null, state: state(key) });
    }
    if (req.method !== 'GET') return send(405, { error: 'Так не ходим' });
    if (url.pathname === '/api/projects') return send(200, projects().map(({ key, name }) => ({ key, name })));
    if (url.pathname === '/api/rev') return send(200, { rev: rev(key) });
    if (url.pathname === '/api/state') return send(200, state(key));
    if (url.pathname === '/api/history') return send(200, board(key).store.history(Number(url.searchParams.get('id'))));
    if (!Object.hasOwn(FILES, url.pathname)) return send(404, { error: 'Такого нет' });
    const file = FILES[url.pathname];
    res.writeHead(200, {
      'Content-Type': `${TYPES[file.split('.').pop()!]}; charset=utf-8`, 'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
    }).end(readFileSync(join(WEB, file)));
  } catch (e) {
    if (!(e instanceof Refusal)) console.error(e);
    send(e instanceof Refusal ? 409 : 500, { error: e instanceof Error ? e.message : String(e) });
  }
}

export function serve(show: boolean) {
  const address = `http://127.0.0.1:${PORT}/`;
  const reveal = () => { if (show) exec(`start "" "${address}"`); };
  createServer(answer)
    .on('error', async (e: NodeJS.ErrnoException) => {
      if (e.code !== 'EADDRINUSE') throw e;
      const ours = await fetch(address + 'api/projects').then(r => r.ok, () => false);
      console.log(ours ? `Доска уже открыта: ${address}` : `Порт ${PORT} занят другой программой, выбери свой в LVPM_PORT`);
      if (ours) reveal();
      else process.exitCode = 1;
    })
    .listen(PORT, '127.0.0.1', () => {
      console.log(`LightVPM: ${address}\nЗакроешь это окно, доска остановится.`);
      reveal();
    });
}
