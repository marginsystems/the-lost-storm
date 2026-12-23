import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { POINTER } from '../pointer.ts';

const css: string = readFileSync(new URL('../pointer.css', import.meta.url), 'utf8');

void test('every pointer of the game is our own drawing with the same tip and the computer pointer as fallback', (): void => {
  for (const value of Object.values(POINTER)) {
    const [name, fallback]: readonly string[] = value.slice('var('.length, -1).split(', ');
    const drawn: string = css.split('\n').find((line: string): boolean => line.trim().startsWith(`${name ?? ''}: `)) ?? '';
    assert.ok(drawn.includes('url("data:image/svg+xml,'), name);
    assert.ok(drawn.endsWith(`") 3 2, ${fallback ?? ''};`), name);
  }
});

const NOT_YET: ReadonlySet<string> = new Set<string>(['tree-share.css']);

void test('no HUD style asks for the computer hand or arrow by itself', (): void => {
  const folder: URL = new URL('./', import.meta.url);
  for (const file of readdirSync(folder).filter((name: string): boolean => name.endsWith('.css') && !NOT_YET.has(name))) {
    assert.doesNotMatch(readFileSync(new URL(file, folder), 'utf8'), /cursor: (?:pointer|default);/, file);
  }
});
