import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CARRIED_MARKS } from './item-travel.ts';

const HUD: URL = new URL('./', import.meta.url);
const read = (name: string): string => readFileSync(new URL(name, HUD), 'utf8');
const names: readonly string[] = readdirSync(HUD);
const styles: string = names.filter((name: string): boolean => name.endsWith('.css')).map(read).join('\n');
const code: string = names.filter((name: string): boolean => name.endsWith('.ts') && !name.endsWith('.test.ts') && name !== 'item-travel.ts').map(read).join('\n');

void test('every mark that lands with its item is one the cells really wear', (): void => {
  for (const mark of CARRIED_MARKS) {
    assert.ok(code.includes(`'${mark}'`), mark);
    assert.ok(styles.includes(`.${mark} {`), mark);
  }
});

void test('a price and the light of a worn slot belong to the cell, not to the item that slides in', (): void => {
  for (const own of ['cell-price', 'cell-worn-light', 'cell-hold']) assert.ok(!CARRIED_MARKS.includes(own), own);
});
