// Settings of this installation: settings.json next to lvpm.ts. The file and every field in it are optional.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..');
const FILE = process.env.LVPM_SETTINGS ?? join(ROOT, 'settings.json');

/** Notepad and PowerShell like to put a byte order mark at the start, JSON.parse does not. */
export function readJson(file: string): any {
  try {
    return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    throw new Error(`${file}: ${(e as Error).message}`);
  }
}

const own: Record<string, any> = existsSync(FILE) ? readJson(FILE) : {};
const lang = String(own.lang ?? 'en');

/** The browser gets this very file as /lang.js. */
export const LANG_FILE = join(ROOT, 'lang', `${lang}.js`);
if (!/^[a-z-]+$/i.test(lang) || !existsSync(LANG_FILE)) throw new Error(`${FILE}: there is no language "${lang}" in lang/`);
export const T = (await import(pathToFileURL(LANG_FILE).href)).default;

/** owner is the human, captain is the lead agent. Helpers are everyone whose name starts with crew. */
export const settings = {
  port: Number(process.env.LVPM_PORT ?? own.port ?? 8425),
  owner: String(own.owner || T.names.owner),
  captain: String(own.captain || T.names.captain),
  crew: String(own.crew || T.names.crew),
};
