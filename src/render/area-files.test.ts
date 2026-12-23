import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { zoneOf } from '../../test/support.ts';
import { areaFiles } from './area-files.ts';
import { zoneModels, zoneSurfaces } from './zone-assets.ts';

const CONTENT: Content = loadContent();

function smaller(path: string): string {
  return `small:${path}`;
}

void test('an area lists its models, its textures in the size the device loads, and the bodies that live there', (): void => {
  const camp = zoneOf(CONTENT, 'hideout');
  const files: ReadonlySet<string> = areaFiles(CONTENT, camp, smaller);
  for (const model of zoneModels(CONTENT, camp)) assert.ok(files.has(model), model);
  for (const id of zoneSurfaces(CONTENT, camp)) {
    const colour: string | undefined = CONTENT.surfaces.get(id)?.color;
    if (colour !== undefined) assert.ok(files.has(smaller(colour)), colour);
  }
  const keeper: string | undefined = CONTENT.rigs.get('timekeeper_figure')?.url;
  assert.ok(keeper !== undefined && files.has(keeper));
});

void test('a body with files of its own elsewhere is not fetched in its public form', (): void => {
  const files: ReadonlySet<string> = areaFiles(CONTENT, zoneOf(CONTENT, 'hall_of_time'), smaller);
  const own = [...CONTENT.rigs.values()].filter((rig): boolean => rig.private !== undefined);
  const shared: ReadonlySet<string> = new Set<string>([...CONTENT.rigs.values()].filter((rig): boolean => rig.private === undefined).map((rig): string => rig.url));
  assert.ok(own.length > 0);
  for (const rig of own) if (!shared.has(rig.url)) assert.ok(!files.has(rig.url), rig.url);
});
