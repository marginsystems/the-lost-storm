import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RAW_CONTENT } from './content.ts';
import { childKeys, contentTextPaths, fitsSource, placeholders, readContentText, TEXT_FIELDS, TEXT_LISTS, withContentText } from './content-text.ts';
import type { ContentText, TextEntry } from './content-text.ts';
import type { RawContent } from './parse.ts';
import { isFields } from './read.ts';

function textAt(raw: RawContent, path: string): string | undefined {
  return contentTextPaths(raw).get(path);
}

void test('array entries are keyed by a unique id and by index otherwise', (): void => {
  assert.deepEqual(childKeys([{ id: 'a' }, { id: 'b' }, 'plain']), ['a', 'b', '2']);
  assert.deepEqual(childKeys([{ id: 'same' }, { id: 'same' }]), ['0', '1']);
});

void test('every shipped text path ends in a text field or a book line', (): void => {
  const paths: ReadonlyMap<string, string> = contentTextPaths(RAW_CONTENT);
  assert.ok(paths.size > 1000);
  for (const path of paths.keys()) {
    const last: string = path.split('/').pop() ?? '';
    assert.ok(TEXT_FIELDS.has(last) || TEXT_LISTS.some((pattern: RegExp): boolean => pattern.test(path)), path);
  }
});

void test('id lists are never text, whatever their field is called', (): void => {
  const paths: readonly string[] = [...contentTextPaths(RAW_CONTENT).keys()];
  assert.ok(paths.some((path: string): boolean => path.startsWith('books/') && /\/lines\/[^/]+$/.test(path)));
  assert.ok(!paths.some((path: string): boolean => !path.startsWith('books/') && /\/lines\/[^/]+$/.test(path)));
  assert.ok(!paths.some((path: string): boolean => /\/holds\/[^/]+$/.test(path)));
  const changed: RawContent = withContentText(RAW_CONTENT, new Map<string, TextEntry>([['npcs/warden_guide/lines/0', { source: 'x', text: 'y' }]]));
  assert.deepEqual(changed.npcs, RAW_CONTENT.npcs);
});

void test('text replaces only the field whose English it was written for', (): void => {
  const english: string | undefined = textAt(RAW_CONTENT, 'skills/cleave/name');
  assert.equal(english, 'Cleave');
  const text: ContentText = new Map<string, TextEntry>([
    ['skills/cleave/name', { source: 'Cleave', text: 'Fendre' }],
    ['skills/cleave/description', { source: 'An older description', text: 'Stale' }],
  ]);
  const changed: RawContent = withContentText(RAW_CONTENT, text);
  assert.equal(textAt(changed, 'skills/cleave/name'), 'Fendre');
  assert.equal(textAt(changed, 'skills/cleave/description'), textAt(RAW_CONTENT, 'skills/cleave/description'));
  assert.equal(textAt(RAW_CONTENT, 'skills/cleave/name'), 'Cleave');
});

void test('ids and numbers are never rewritten', (): void => {
  const text: ContentText = new Map<string, TextEntry>([['skills/cleave/id', { source: 'cleave', text: 'changed' }]]);
  const changed: RawContent = withContentText(RAW_CONTENT, text);
  const skills: unknown = changed.skills;
  assert.ok(Array.isArray(skills));
  const list: readonly unknown[] = skills;
  const cleave: unknown = list.find((entry: unknown): boolean => isFields(entry) && entry['id'] === 'cleave');
  assert.ok(isFields(cleave));
});

void test('a translation must keep the placeholders of its source', (): void => {
  assert.deepEqual(placeholders('For {name}, {count} times'), ['{count}', '{name}']);
  assert.equal(fitsSource({ source: 'For {name}.', text: '{name}에게.' }, 'For {name}.'), true);
  assert.equal(fitsSource({ source: 'For {name}.', text: '당신에게.' }, 'For {name}.'), false);
});

void test('no text leaves the content as it was', (): void => {
  assert.equal(withContentText(RAW_CONTENT, new Map<string, TextEntry>()), RAW_CONTENT);
});

void test('reading text keeps only English and translation pairs', (): void => {
  const read: ContentText = readContentText({ 'a/name': ['A', 'Ā'], 'b/name': ['B'], 'c/name': 'C', 'd/name': ['D', ''] });
  assert.deepEqual([...read.keys()], ['a/name']);
  assert.deepEqual(readContentText(null).size, 0);
});
