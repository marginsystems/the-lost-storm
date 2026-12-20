import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { MomentEcho } from '../../sim/content/moment-types.ts';
import type { Content } from '../../sim/content/types.ts';
import type { CharacterLibrary } from './character-loader.ts';
import { createMomentFigures } from './moment-figures.ts';

const CONTENT: Content = loadContent();

void test('with nothing loaded no echo is ready and none counts', (): void => {
  const library: CharacterLibrary = { rigs: new Map(), wearables: new Map(), attachments: new Map() };
  const figures = createMomentFigures({ content: CONTENT, library, feather: false });
  assert.equal(figures.readyCount(), 0);
  const echo: MomentEcho | undefined = [...CONTENT.moments.defs.values()].flatMap((def): readonly MomentEcho[] => def.echoes)[0];
  assert.ok(echo !== undefined);
  assert.equal(figures.ready(echo), null);
});
