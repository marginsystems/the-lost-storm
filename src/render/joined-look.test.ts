import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Color, MeshStandardMaterial, Texture } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { InnerLight } from '../../sim/content/rig-types.ts';
import type { Content, MonsterDef, RigDef } from '../../sim/content/types.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import { must } from '../../test/support.ts';
import type { ArmourTrim } from './armour-finish.ts';
import { armourTrim, finishOf } from './armour-finish.ts';
import { crestFor } from './boss-crests.ts';
import { CORNER_SOURCE } from './corner-material.ts';
import { cornerLookOf } from './corner-paint.ts';
import { joinsBody, markCorners } from './joined-look.ts';

const CONTENT: Content = loadContent();
const RIG: string = 'hero_man';

function enemy(like: (def: MonsterDef) => boolean): MonsterDef {
  return must([...CONTENT.monsters.values()].find(like), 'enemy');
}

function joins(source: MeshStandardMaterial, trim: ArmourTrim | null = null, lamps: number = 1): boolean {
  const made: MeshStandardMaterial = source.clone();
  markCorners(source, made, lamps, trim, true);
  return cornerLookOf(made) !== null;
}

void test('people around the hero and plain enemies are joined, the hero, bosses and bodies with a skin of their own are not', (): void => {
  assert.equal(joinsBody({ bystander: true }, RIG), true);
  assert.equal(joinsBody({}, RIG), false);
  assert.equal(joinsBody({ bystander: true }, MAGE_RIG), false);
  assert.equal(joinsBody({ bystander: true, secondaryMotion: true }, RIG), false);
  assert.equal(joinsBody({ enemy: enemy((def: MonsterDef): boolean => def.boss === null && def.crust === null && crestFor(def) === undefined) }, RIG), true);
  assert.equal(joinsBody({ enemy: enemy((def: MonsterDef): boolean => def.boss !== null) }, RIG), false);
  const plain: MonsterDef = enemy((def: MonsterDef): boolean => def.boss === null && def.crust === null && crestFor(def) === undefined);
  const inner: InnerLight = must([...CONTENT.rigs.values()].map((rig: RigDef): InnerLight | undefined => rig.private?.innerLight).find((light: InnerLight | undefined): boolean => light !== undefined), 'inner light');
  assert.equal(joinsBody({ enemy: plain, inner }, RIG), false);
  assert.equal(joinsBody({ enemy: { ...plain, mantle: 'dial' } }, RIG), false);
});

void test('a see-through, cut-out or glowing piece stays apart', (): void => {
  const plain: MeshStandardMaterial = new MeshStandardMaterial();
  assert.equal(joins(plain), true);
  assert.equal(joins(plain, null, 2), false);
  assert.equal(joins(CORNER_SOURCE), false);
  const apart: readonly MeshStandardMaterial[] = [
    new MeshStandardMaterial({ transparent: true }),
    new MeshStandardMaterial({ alphaTest: 0.5 }),
    new MeshStandardMaterial({ alphaMap: new Texture() }),
    new MeshStandardMaterial({ emissiveMap: new Texture() }),
    new MeshStandardMaterial({ emissive: new Color(0, 1, 0), emissiveIntensity: 2 }),
  ];
  for (const material of apart) assert.equal(joins(material), false);
});

void test('a legendary piece keeps its enamel and stays apart, any other finished piece joins', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  material.name = 'leather';
  const trims: readonly ArmourTrim[] = [...CONTENT.wearables.values()].flatMap((def): ArmourTrim[] => {
    const trim: ArmourTrim | null = armourTrim('leather', new BoxGeometry(), { def, finish: finishOf(CONTENT, def), frame: 'man' });
    return trim === null ? [] : [trim];
  });
  const royal: ArmourTrim = must(trims.find((trim: ArmourTrim): boolean => trim.royal), 'royal');
  const common: ArmourTrim = must(trims.find((trim: ArmourTrim): boolean => !trim.royal), 'common');
  assert.equal(joins(material, royal), false);
  assert.equal(joins(material, common), true);
});
