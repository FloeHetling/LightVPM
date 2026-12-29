// Packs the skill together with LightVPM into one file: node skills/pack.mjs [file]. Takes what is committed, not what is on the disk.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const NAME = 'kanban-swarm-mode';
const out = resolve(process.argv[2] ?? `${NAME}.skill`);
const index = join(tmpdir(), `lvpm-pack-${process.pid}`);
const git = (...args) => execFileSync('git', args, {
  cwd: join(import.meta.dirname, '..'), encoding: 'utf8', env: { ...process.env, GIT_INDEX_FILE: index },
}).trim();

try {
  git('read-tree', '--empty');
  git('read-tree', `--prefix=${NAME}/`, `HEAD:skills/${NAME}`);
  git('read-tree', `--prefix=${NAME}/lightvpm/`, 'HEAD');
  git('rm', '-r', '-f', '-q', '--cached', `${NAME}/lightvpm/skills`);
  git('-c', 'core.autocrlf=false', 'archive', '--format=zip', '-o', out, git('write-tree'));
  console.log(out);
} finally {
  rmSync(index, { force: true });
}
