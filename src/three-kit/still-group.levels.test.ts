import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Object3D, Scene } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef, ZoneDef, ZoneProp } from '../../sim/content/types.ts';
import { zoneOf } from '../../test/support.ts';
import { QUALITY_TIERS } from '../mobile/quality.ts';
import { propCell } from '../render/prop-cells.ts';
import type { StaticPlacement } from '../render/zone-placements.ts';
import { appearance, staticPlacements } from '../render/zone-placements.ts';
import type { StillGroup } from './still-group.ts';
import { stillGroupIn } from './still-group.ts';

const STILL: Readonly<Record<string, number>> = { lava_depths: 1489, lava_depths_2: 1440, lava_depths_3: 1350, ledger_hall: 193, ledger_hall_2: 196, ledger_hall_3: 167, ledger_court: 36 };

const content: Content = loadContent();

function defOf(id: string): PropDef | undefined {
  return content.props.get(id);
}

function alone({ prop, when }: ZoneProp): boolean {
  return when.length > 0 || (defOf(prop)?.cache ?? null) !== null;
}

function stillThings(zone: ZoneDef): number {
  const batches: Set<string> = new Set<string>();
  const batch = (prop: string, x: number, z: number, size: number, casts: boolean): void => {
    const def: PropDef | undefined = defOf(prop);
    if (def !== undefined) batches.add(`${prop}:${appearance(def.model, def.scale * size, x, z).model}:${String(casts && def.shadow)}:${propCell(x, z)}`);
  };
  staticPlacements(content, zone, QUALITY_TIERS.desktop.barrierRows).forEach(({ prop, x, z, size, castShadow }: StaticPlacement): void => batch(prop, x, z, size, castShadow));
  const caches: readonly ZoneProp[] = zone.props.filter(alone);
  for (const prop of zone.props) if (!alone(prop) && defOf(prop.prop)?.lid === null) batch(prop.prop, prop.x, prop.z, 1, true);
  return batches.size + caches.length;
}

for (const [id, pinned] of Object.entries(STILL)) {
  void test(`${id} places its still things once, not in every frame`, (): void => {
    const things: number = stillThings(zoneOf(content, id));
    const scene: Scene = new Scene();
    const still: StillGroup = stillGroupIn(scene);
    const made: { count: number } = { count: 0 };
    class Thing extends Object3D {
      override updateMatrix(): void {
        made.count += 1;
        super.updateMatrix();
      }
    }
    for (let index: number = 0; index < things; index += 1) still.add(new Thing());
    scene.updateMatrixWorld();
    const first: number = made.count;
    scene.updateMatrixWorld();
    assert.deepEqual([first, made.count - first], [pinned, 0]);
  });
}
