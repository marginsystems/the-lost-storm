import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const SIDEWAYS: string = '@media (max-height: 500px) and (orientation: landscape) {';
const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

void test('the sideways bag and desks hold on the widest phones, which are more than 900 pixels wide', (): void => {
  for (const file of ['./bag.css', './trade-phone.css']) {
    const css: string = read(file);
    assert.ok(css.includes(SIDEWAYS), file);
    assert.doesNotMatch(css, /max-width: 900px\) and \(max-height/, file);
  }
});
