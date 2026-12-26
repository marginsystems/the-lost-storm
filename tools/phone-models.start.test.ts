import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import type { Content, HeroDef } from '../sim/content/types.ts';
import { heroRig } from '../sim/hero.ts';
import { frameOf, heroBase, lookOf, wearLayers, type WearLayer } from '../sim/wear.ts';
import { createWorld } from '../sim/world/create.ts';
import type { World } from '../sim/world/types.ts';
import { PHONE_MODELS, modelFile } from '../src/mobile/phone-models.ts';
import { must } from '../test/support.ts';
import { PHONE_COPY } from './phone-models.ts';

const CONTENT: Content = loadContent();
const LIMIT_BYTES = { phone: 5_500_000, computer: 14_000_000 } as const;
const COMPUTER_EDGE: number = 4096;
const REPACK: string = 'encode its pictures again with node tools/repack-models.ts 84 <model.glb>, then run node tools/phone-models.ts';

function startFiles(hero: string): readonly string[] {
  const rig: string = heroRig(CONTENT, hero);
  const world: World = createWorld(CONTENT, { seed: 3, save: null, opening: true, hero });
  const worn: readonly string[] = lookOf(CONTENT, rig, heroBase(CONTENT, rig), world.player.equipped).wearables;
  const layers: WearLayer[] = worn.flatMap((id: string): readonly WearLayer[] => wearLayers(must(CONTENT.wearables.get(id), id), frameOf(CONTENT, rig)));
  return [...new Set<string>([must(CONTENT.rigs.get(rig), rig).url, ...layers.map((layer: WearLayer): string => layer.model)])];
}

function bytesOf(paths: readonly string[], longestEdge: number): number {
  return paths.reduce((sum: number, path: string): number => sum + statSync(join(PHONE_COPY.publicFolder, modelFile(path, longestEdge))).size, 0);
}

void test('the files a new hero waits for before the first step stay light', (): void => {
  const heroes: readonly string[] = CONTENT.player.heroes.map((hero: HeroDef): string => hero.id);
  assert.ok(heroes.length > 1);
  for (const hero of heroes) {
    const files: readonly string[] = startFiles(hero);
    assert.ok(files.length > 1, hero);
    const computer: number = bytesOf(files, COMPUTER_EDGE);
    const phone: number = bytesOf(files, PHONE_MODELS.longestEdge);
    assert.ok(computer <= LIMIT_BYTES.computer, `a new ${hero} waits for ${computer} bytes on a computer (${files.join(', ')}): ${REPACK}`);
    assert.ok(phone <= LIMIT_BYTES.phone, `a new ${hero} waits for ${phone} bytes on a phone (${files.join(', ')}): ${REPACK}`);
  }
});
