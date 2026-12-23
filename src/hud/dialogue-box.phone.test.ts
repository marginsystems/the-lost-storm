import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css: string = readFileSync(new URL('./dialogue.css', import.meta.url), 'utf8');

function ruleBody(selector: string): string {
  const block: string | undefined = css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector);
  return block === undefined ? '' : (block.split('{')[1] ?? '');
}

void test('on a phone the shade has faded in fully where the words begin, so no letter is drawn faint', (): void => {
  const box: string = ruleBody('body.touch .hud-dialogue');
  assert.ok(box.includes('padding: 30px var(--dialogue-side) 10px'), box);
  assert.ok(box.includes('#000 var(--dialogue-side), #000 calc(100% - var(--dialogue-side))'), box);
});

void test('on a phone the name has a row to itself and the role stands under it', (): void => {
  assert.ok(ruleBody('body.touch .dialogue-name').includes('grid-area: 1 / 2'));
  assert.ok(ruleBody('body.touch .dialogue-title').includes('grid-area: 2 / 1 / auto / -1'));
});
