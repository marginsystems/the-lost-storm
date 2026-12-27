import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, CylinderGeometry, Vector3 } from 'three';
import { ARMOUR_MATERIALS } from '../sim/content/types.ts';
import type { Soup } from './mage-cloth-shape.ts';
import { fitLeg, legCraft } from './traveller-legs.ts';
import type { Ornament } from './traveller-regalia.ts';

function mock(legs: boolean): Soup {
  const halves = [-0.091, 0.091].flatMap((x: number): number[] => {
    const shaft = new CylinderGeometry(0.063, 0.058, 0.49, 24).translate(x, legs ? 0.69 : 0.29, legs ? -0.043 : -0.065);
    const foot = new BoxGeometry(0.1, 0.078, 0.29).translate(x, 0.039, 0.015);
    return (legs ? [shaft] : [shaft, foot]).flatMap((shape: CylinderGeometry | BoxGeometry): number[] => Array.from(shape.toNonIndexed().getAttribute('position').array));
  });
  return { corners: Float64Array.from(halves) };
}

void test('the man’s trouser cuffs tuck into the boots while sole, knee height and waist stay in place', (): void => {
  for (const name of ['Peasant_Legs', 'Ranger_Legs', 'Warden_Legs']) {
    const outside = new Vector3(0.189, 0.54, 0.056);
    const tucked = fitLeg(name, outside);
    const waist = new Vector3(0.162, 1.034, -0.077);
    assert.ok(tucked.x < outside.x && tucked.x > 0.091);
    assert.ok(tucked.z < outside.z && tucked.z > 0);
    assert.equal(tucked.y, outside.y);
    assert.equal(fitLeg(name, new Vector3(-outside.x, outside.y, outside.z)).x, -tucked.x);
    assert.deepEqual(fitLeg(name, waist), waist);
    if (name === 'Peasant_Legs') assert.ok(tucked.x < 0.178);
  }
  const sole = new Vector3(0.133, -0.0039, 0.163);
  const cuff = new Vector3(0.178, 0.5564, 0.068);
  const welt = new Vector3(0.144, 0.318, 0.056);
  for (const name of ['Warden_Feet', 'Ranger_Feet', 'Peasant_Feet']) {
    const toe = fitLeg(name, sole);
    assert.equal(toe.y, sole.y);
    assert.equal(toe.z, sole.z);
    assert.ok(toe.x < sole.x && toe.x > 0.128);
    const fitted = fitLeg(name, welt);
    assert.ok(fitted.x < welt.x && fitted.z < welt.z);
    const folded = fitLeg(name, cuff);
    assert.ok(folded.x < 0.17 && folded.z < cuff.z);
    assert.ok(folded.y > 0.47 && folded.y < 0.49);
  }
  assert.ok(fitLeg('Warden_Feet', new Vector3(0.204, 0.512, 0.084)).x < 0.19);
});

void test('each lower armour family fits both limbs, leaves the boot joint clear and carries its own construction', (): void => {
  const shin: Soup = mock(false);
  const thigh: Soup = mock(true);
  for (const [name, soup] of [['Peasant_Legs', thigh], ['Peasant_Feet', shin], ['Ranger_Legs', thigh], ['Ranger_Feet', shin], ['Warden_Legs', thigh], ['Warden_Feet', shin]] as const) {
    for (const kind of ARMOUR_MATERIALS) {
      if (name.startsWith('Peasant_') && kind !== 'cloth' && (name === 'Peasant_Feet' || kind !== 'leather')) continue;
      if (name.startsWith('Warden_') && kind !== 'leather') continue;
      const parts: Ornament[] = legCraft(name, soup, kind);
      const materials: Set<string> = new Set(parts.map(({ cut }: Ornament): string => cut.material));
      assert.ok(!materials.has('trim') && !materials.has('jewel'));
      if (soup === shin || kind === 'leather') assert.ok(materials.has('strap'));
      if (kind === 'mail') assert.ok(materials.has('links'));
      if (kind === 'plate') {
        assert.ok(materials.has('steel') && materials.has('strap'));
        const plate: Ornament[] = parts.filter(({ cut }: Ornament): boolean => cut.material === 'steel');
        const height = plate.some(({ cut }: Ornament): boolean => cut.positions.some((value: number, index: number): boolean => index % 3 === 1 && value > (soup === thigh ? 0.85 : 0.52)));
        const rear = parts.some(({ cut }: Ornament): boolean => cut.positions.some((value: number, index: number): boolean => index % 3 === 2 && value < -0.103));
        assert.ok(height && rear, name);
      }
      if (kind === 'cloth') assert.ok([...materials].every((key: string): boolean => ['lining', 'strap'].includes(key)));
      const sides: Set<number> = new Set();
      for (const { cut, pin } of parts) {
        const sign: number = Math.sign(cut.positions[0] ?? 0);
        sides.add(sign);
        assert.ok(cut.indices.length > 0 && cut.indices.every((index: number): boolean => index >= 0 && index * 3 < cut.positions.length));
        assert.ok(cut.normals.length === cut.positions.length && cut.normals.every(Number.isFinite));
        assert.ok(3 * cut.uvs.length === 2 * cut.positions.length && cut.uvs.every(Number.isFinite));
        if (cut.material === 'links') {
          const weave: number = Math.max(...cut.uvs);
          assert.ok(weave > 0.35 && weave < 0.75);
        }
        assert.ok(cut.positions.every(Number.isFinite));
        if (pin !== undefined) assert.equal(Math.sign(pin.x), sign);
        for (let i: number = 0; i < cut.positions.length; i += 3) {
          const at = new Vector3().fromArray(cut.positions, i);
          assert.ok(at.x * sign > 0);
          assert.ok(soup === thigh ? at.y > 0.54 && at.y < 0.9 : at.y > 0 && at.y < 0.54);
        }
      }
      assert.deepEqual(sides, new Set([-1, 1]));
    }
  }
  assert.throws((): void => void legCraft('Ranger_Feet', { corners: new Float64Array() }, 'plate'), /Missing leg/);
});
