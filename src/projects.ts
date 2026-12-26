// Which projects LightVPM knows. One code for all, every project has its own database.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { sessionMarks, activeHours } from './activity.ts';
import { T, readJson } from './settings.ts';
import { Refusal, Store } from './store.ts';

/**
 * sessions: folder with the agent's session logs, used to guess the time spent.
 * board: where the database is, relative to dir. By default .lightvpm/board.db.
 */
export type Project = { key: string; name: string; dir: string; sessions?: string; board?: string };

const LIST = process.env.LVPM_PROJECTS ?? join(import.meta.dirname, '..', 'projects.json');
const HOME = '.lightvpm';

// On Windows and macOS the case of a path means nothing.
const plain = (path: string) => (process.platform === 'linux' ? resolve(path) : resolve(path).toLowerCase());
const same = (a: string, b: string) => plain(a) === plain(b);

export function projects(): Project[] {
  return existsSync(LIST) ? readJson(LIST) : [];
}

/** Claude Code keeps the logs of a project in a folder named after its path. */
function claudeSessions(dir: string): string {
  const config = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude');
  return join(config, 'projects', dir.replace(/[^A-Za-z0-9]/g, '-'));
}

/** Registering the same folder again changes only what was given. */
export function register(dir: string, key: string, { name, board, sessions }: Partial<Project> = {}): Project {
  dir = resolve(dir);
  if (!existsSync(dir)) throw new Refusal(T.projects.noFolder(dir));
  if (!/^[a-z0-9-]+$/.test(key ?? '')) throw new Refusal(T.projects.badKey);
  const old = projects().find(p => same(p.dir, dir));
  const rest = projects().filter(p => !same(p.dir, dir));
  if (rest.some(p => p.key === key)) throw new Refusal(T.projects.keyTaken(key));
  const project: Project = {
    key, name: name || old?.name || basename(dir), dir, sessions: sessions ?? old?.sessions ?? claudeSessions(dir),
  };
  board ??= old?.board;
  if (board) project.board = board;
  else {
    // The board is personal: the folder hides itself from git.
    mkdirSync(join(dir, HOME), { recursive: true });
    writeFileSync(join(dir, HOME, '.gitignore'), '*\n');
  }
  open(project).close();
  writeFileSync(LIST, JSON.stringify([...rest, project], null, 2) + '\n');
  return project;
}

/** By key, by LVPM_PROJECT or by the folder we are in. */
export function find(key = process.env.LVPM_PROJECT): Project {
  const list = projects();
  if (key) {
    const hit = list.find(p => p.key === key);
    if (hit) return hit;
  } else {
    for (let at = process.cwd(); ; at = dirname(at)) {
      const hit = list.find(p => same(p.dir, at));
      if (hit) return hit;
      if (dirname(at) === at) break;
    }
  }
  const known = T.projects.known(list.map(p => p.key).join(', '));
  throw new Refusal(`${key ? T.projects.unknown(key) : T.projects.notHere}. ${known}`);
}

export const boardFile = (p: Project) => resolve(p.dir, p.board || join(HOME, 'board.db'));

export function open(p: Project, who?: string): Store {
  return new Store(boardFile(p), who, since => {
    const from = Date.parse(since);
    try {
      return activeHours(sessionMarks(p.sessions ?? '', from), from, Date.now());
    } catch {
      return activeHours([], from, Date.now()); // a time guess is no reason to fail moving a card
    }
  });
}
