import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BodyGloss } from './coat-types.ts';
import { loadContent } from './content.ts';
import { bodyGloss } from './parse-rig-coat.ts';
import { ContentError } from './read.ts';

const GLOSS: Readonly<Record<string, unknown>> = { cloth: 0.9, skin: 0.6, raw: 0.4, gilt: 0 };

void test('a gloss gives a roughness for cloth, skin and raw flesh, and how much of the gold is metal', (): void => {
  assert.deepEqual(bodyGloss(GLOSS, 'gloss'), GLOSS);
  assert.throws((): unknown => bodyGloss({ ...GLOSS, cloth: 0 }, 'gloss'), ContentError);
  assert.throws((): unknown => bodyGloss({ ...GLOSS, skin: 1.2 }, 'gloss'), ContentError);
});

void test('on every enemy that has one, cloth is duller than skin and skin duller than raw flesh', (): void => {
  let worn: number = 0;
  for (const { id, private: body } of loadContent().rigs.values()) {
    const gloss: BodyGloss | undefined = body?.gloss;
    if (gloss === undefined) continue;
    worn += 1;
    assert.ok(gloss.cloth > gloss.skin && gloss.skin > gloss.raw, id);
  }
  assert.ok(worn > 0);
});
