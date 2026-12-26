// Какие проекты знает LightVPM. Код один на всех, база у каждого своя: <проект>/.agents/.personal/board.db
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { sessionMarks, activeHours } from './activity.ts';
import { Refusal, Store } from './store.ts';

/** sessions: папка с журналами сессий агента, по ним прикидываем время. */
export type Project = { key: string; name: string; dir: string; sessions: string };

const LIST = process.env.LVPM_PROJECTS ?? join(import.meta.dirname, '..', 'projects.json');
const same = (a: string, b: string) => resolve(a).toLowerCase() === resolve(b).toLowerCase();

export function projects(): Project[] {
  return existsSync(LIST) ? JSON.parse(readFileSync(LIST, 'utf8')) : [];
}

export function register(dir: string, key: string, name = ''): Project {
  dir = resolve(dir);
  if (!existsSync(dir)) throw new Refusal(`Папки ${dir} нет`);
  if (!/^[a-z0-9-]+$/.test(key ?? '')) throw new Refusal('Ключ проекта: латиница, цифры и дефис, например btb');
  const list = projects().filter(p => !same(p.dir, dir));
  if (list.some(p => p.key === key)) throw new Refusal(`Ключ ${key} уже занят`);
  const config = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude');
  const project = {
    key, name: name || basename(dir), dir, sessions: join(config, 'projects', dir.replace(/[^A-Za-z0-9]/g, '-')),
  };
  writeFileSync(LIST, JSON.stringify([...list, project], null, 2) + '\n');
  open(project).close();
  return project;
}

/** По ключу, по LVPM_PROJECT или по папке, в которой стоим. */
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
  const known = list.map(p => p.key).join(', ') || 'пока никаких, заведи через init';
  throw new Refusal(`${key ? `Проекта ${key} нет` : 'Не вижу проекта в этой папке, добавь --project'}. Есть: ${known}`);
}

export const boardFile = (p: Project) => join(p.dir, '.agents', '.personal', 'board.db');

export function open(p: Project, who?: string): Store {
  return new Store(boardFile(p), who, since => {
    const from = Date.parse(since);
    try {
      return activeHours(sessionMarks(p.sessions, from), from, Date.now());
    } catch {
      return activeHours([], from, Date.now()); // прикидка времени не повод сорвать перенос карточки
    }
  });
}
