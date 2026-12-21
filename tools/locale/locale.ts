import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseHints, hintSources } from '../../sim/content/hints.ts';
import { RAW_CONTENT } from '../../sim/content/content.ts';
import { contentTextPaths } from '../../sim/content/content-text.ts';
import { isFields } from '../../sim/content/read.ts';
import type { UiEntry } from '../../sim/text/translate.ts';
import { readUiEntry } from '../../src/locale/locale-pack.ts';
import { coverage, keyTable, mergeTranslations, pseudoLocale, readLocaleFile, writeLocaleFile } from './locale-file.ts';
import type { Coverage, LocaleFile, MergeResult, UiKey } from './locale-file.ts';
import { stdout } from 'node:process';

const LOCALE_DIR: string = 'data/locales';
const CODE_ROOTS: readonly string[] = ['src', 'sim'];

function codeFiles(root: string): readonly string[] {
  const out: string[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.ts') || entry.name.endsWith('.test.ts')) continue;
    out.push(join(entry.parentPath, entry.name));
  }
  return out;
}

function sources(): ReadonlyMap<string, UiKey> {
  const table: Map<string, UiKey> = new Map<string, UiKey>(keyTable(CODE_ROOTS.flatMap(codeFiles).map((path: string): string => readFileSync(path, 'utf8'))));
  for (const text of hintSources(parseHints(JSON.parse(readFileSync('data/hints.json', 'utf8'))))) {
    if (!table.has(text)) table.set(text, { key: text, one: null });
  }
  return table;
}

function localePath(id: string): string {
  return join(LOCALE_DIR, `${id}.json`);
}

function readLocale(id: string): LocaleFile {
  const file: LocaleFile | null = readLocaleFile(JSON.parse(readFileSync(localePath(id), 'utf8')));
  if (file === null) throw new Error(`${localePath(id)} is not a locale file`);
  return file;
}

function localeIds(): readonly string[] {
  return readdirSync(LOCALE_DIR).filter((name: string): boolean => name.endsWith('.json')).map((name: string): string => name.replace(/\.json$/, ''));
}

function report(english: ReadonlyMap<string, string>, keys: ReadonlyMap<string, UiKey>): void {
  stdout.write(`content ${english.size} strings, interface ${keys.size} strings\n`);
  for (const id of localeIds()) {
    const found: Coverage = coverage(readLocale(id), english, keys);
    stdout.write(`${id}: content ${found.contentOk} ok, ${found.contentMissing.length} missing, ${found.contentStale.length} stale; interface ${found.uiOk} ok, ${found.uiMissing.length} missing, ${found.uiUnused.length} unused\n`);
  }
}

function missing(id: string, out: string, english: ReadonlyMap<string, string>, keys: ReadonlyMap<string, UiKey>): void {
  const file: LocaleFile = readLocale(id);
  const found: Coverage = coverage(file, english, keys);
  const content: Record<string, string> = {};
  for (const path of [...found.contentMissing, ...found.contentStale]) content[path] = english.get(path) ?? '';
  const ui: Record<string, UiEntry> = {};
  for (const source of found.uiMissing) {
    const known: UiKey | undefined = keys.get(source);
    ui[source] = known === undefined || known.one === null ? source : { one: known.one, other: source };
  }
  writeFileSync(out, `${JSON.stringify({ ui, content }, null, 1)}\n`);
  stdout.write(`${id}: wrote ${Object.keys(ui).length} interface and ${Object.keys(content).length} content strings to ${out}\n`);
}

function readTranslations(path: string): { content: Map<string, string>; ui: Map<string, UiEntry> } {
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
  const content: Map<string, string> = new Map<string, string>();
  const ui: Map<string, UiEntry> = new Map<string, UiEntry>();
  if (!isFields(value)) return { content, ui };
  const rawContent: unknown = value['content'];
  if (isFields(rawContent)) for (const [k, v] of Object.entries(rawContent)) if (typeof v === 'string') content.set(k, v);
  const rawUi: unknown = value['ui'];
  if (isFields(rawUi)) {
    for (const [k, v] of Object.entries(rawUi)) {
      const entry: UiEntry | null = readUiEntry(v);
      if (entry !== null) ui.set(k, entry);
    }
  }
  return { content, ui };
}

function merge(id: string, paths: readonly string[], english: ReadonlyMap<string, string>, keys: ReadonlyMap<string, UiKey>): void {
  let file: LocaleFile = readLocale(id);
  for (const path of paths) {
    const result: MergeResult = mergeTranslations(file, english, keys, readTranslations(path));
    file = result.file;
    for (const refused of result.rejected) stdout.write(`refused ${refused}\n`);
  }
  writeFileSync(localePath(id), writeLocaleFile(file));
  stdout.write(`${id}: ${file.content.size} content and ${file.ui.size} interface strings\n`);
}

function main(argv: readonly string[]): void {
  const [command, id, ...rest]: readonly (string | undefined)[] = argv;
  const english: ReadonlyMap<string, string> = contentTextPaths(RAW_CONTENT);
  const keys: ReadonlyMap<string, UiKey> = sources();
  if (command === 'report') {
    report(english, keys);
    return;
  }
  if (command === 'missing' && id !== undefined && rest[0] !== undefined) {
    missing(id, rest[0], english, keys);
    return;
  }
  if (command === 'merge' && id !== undefined && rest.length > 0) {
    merge(id, rest.filter((path: string | undefined): path is string => path !== undefined), english, keys);
    return;
  }
  if (command === 'pseudo' && id !== undefined && rest[0] !== undefined) {
    writeFileSync(rest[0], writeLocaleFile(pseudoLocale(id, english, keys)));
    stdout.write(`wrote a pseudo ${id} to ${rest[0]}\n`);
    return;
  }
  stdout.write('usage: node tools/locale/locale.ts report | missing <id> <out.json> | merge <id> <in.json>... | pseudo <id> <out.json>\n');
}

main(process.argv.slice(2));
