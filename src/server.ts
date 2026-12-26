// The board in a browser. Listens to this machine only.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { exec } from 'node:child_process';
import { join } from 'node:path';
import { boardFile, find, open, projects } from './projects.ts';
import { LANG_FILE, T, settings } from './settings.ts';
import { Refusal, Store } from './store.ts';

const PORT = settings.port;
const WEB = join(import.meta.dirname, '..', 'web');
const FILES: Record<string, string> = {
  '/': join(WEB, 'index.html'), '/style.css': join(WEB, 'style.css'), '/app.js': join(WEB, 'app.js'),
  '/drag.js': join(WEB, 'drag.js'), '/gantt.js': join(WEB, 'gantt.js'), '/lang.js': LANG_FILE,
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

// The second connection writes nothing: it notices any change made elsewhere, even one that bypassed our commands.
const boards = new Map<string, { store: Store; watch: DatabaseSync }>();
const boot = Date.now();

function board(key: string) {
  let b = boards.get(key);
  if (!b) {
    const project = find(key);
    const store = open(project, settings.owner);
    store.backup();
    b = { store, watch: new DatabaseSync(boardFile(project), { readOnly: true }) };
    boards.set(key, b);
  }
  return b;
}

const rev = (key: string) => `${boot}-${(board(key).watch.prepare('PRAGMA data_version').get() as any).data_version}`;

// The mark is taken before reading: a change that slips in between causes an extra refresh instead of being lost.
function state(key: string) {
  const mark = rev(key);
  return { ...board(key).store.state(), rev: mark, project: key };
}

async function body(req: IncomingMessage): Promise<any> {
  let text = '';
  for await (const chunk of req.setEncoding('utf8')) {
    text += chunk;
    if (text.length > 1_000_000) throw new Refusal(T.server.tooLong);
  }
  return JSON.parse(text);
}

async function answer(req: IncomingMessage, res: ServerResponse) {
  const send = (code: number, data: unknown) =>
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      .end(JSON.stringify(data));
  // Another site open in the same browser must not reach the board.
  const hosts = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
  const origin = req.headers.origin;
  if (!hosts.includes(req.headers.host ?? '') || (origin && !hosts.some(h => origin === `http://${h}`)))
    return send(403, { error: T.server.strangers });
  const url = new URL(req.url ?? '/', `http://${hosts[0]}`);
  const key = url.searchParams.get('p') ?? '';
  try {
    if (req.method === 'POST' && url.pathname === '/api/do') {
      if (!req.headers['content-type']?.startsWith('application/json')) return send(415, { error: T.server.needJson });
      const { cmd, args } = await body(req);
      if (!Object.hasOwn(COMMANDS, cmd)) throw new Refusal(T.server.noCommand(cmd));
      const result = COMMANDS[cmd](board(key).store, args ?? {});
      return send(200, { result: result ?? null, state: state(key) });
    }
    if (req.method !== 'GET') return send(405, { error: T.server.badMethod });
    if (url.pathname === '/api/projects') return send(200, projects().map(({ key, name }) => ({ key, name })));
    if (url.pathname === '/api/rev') return send(200, { rev: rev(key) });
    if (url.pathname === '/api/state') return send(200, state(key));
    if (url.pathname === '/api/history') return send(200, board(key).store.history(Number(url.searchParams.get('id'))));
    if (!Object.hasOwn(FILES, url.pathname)) return send(404, { error: T.server.notFound });
    const file = FILES[url.pathname];
    const type = file.split('.').pop()!;
    const content = readFileSync(file, 'utf8');
    res.writeHead(200, {
      'Content-Type': `${TYPES[type]}; charset=utf-8`, 'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
    }).end(type === 'html' ? content.replace(/{{(\w+)}}/g, (_, name) => (name === 'lang' ? T.code : T.page[name])) : content);
  } catch (e) {
    if (!(e instanceof Refusal)) console.error(e);
    send(e instanceof Refusal ? 409 : 500, { error: e instanceof Error ? e.message : String(e) });
  }
}

const OPENER: Record<string, string> = { win32: 'start ""', darwin: 'open' };

export function serve(show: boolean) {
  const address = `http://127.0.0.1:${PORT}/`;
  const reveal = () => { if (show) exec(`${OPENER[process.platform] ?? 'xdg-open'} "${address}"`); };
  createServer(answer)
    .on('error', async (e: NodeJS.ErrnoException) => {
      if (e.code !== 'EADDRINUSE') throw e;
      const ours = await fetch(address + 'api/projects').then(r => r.ok, () => false);
      console.log(ours ? T.server.alreadyOpen(address) : T.server.portTaken(PORT));
      if (ours) reveal();
      else process.exitCode = 1;
    })
    .listen(PORT, '127.0.0.1', () => {
      console.log(T.server.started(address));
      reveal();
    });
}
