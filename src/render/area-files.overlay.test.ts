import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, WearableDef } from '../../sim/content/types.ts';
import { must, zoneOf } from '../../test/support.ts';
import { areaFiles } from './area-files.ts';

void test('area prefetch includes the matching overlay alongside the tunic', (): void => {
  const content: Content = loadContent();
  const tunic: WearableDef = must(content.wearables.get('undertunic'), 'tunic');
  const extra: string = 'models/wear/man/guard.glb';
  const withGuard: WearableDef = { ...tunic, overlay: { frame: 'man', model: extra, pieces: ['Guard'], replaces: [] } };
  const wardrobe: Content = { ...content, wearables: new Map(content.wearables).set(tunic.id, withGuard) };
  const files: Set<string> = areaFiles(wardrobe, zoneOf(wardrobe, 'hideout'), (path: string): string => path);
  assert.ok(files.has('models/wear/man/peasant.glb'));
  assert.ok(files.has(extra));
});
