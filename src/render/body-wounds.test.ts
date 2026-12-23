import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BODY_MATERIALS } from '../../sim/content/monster-types.ts';
import type { BodyMaterial } from '../../sim/content/types.ts';
import { BODY_WOUNDS, createWounds, WOUND_DECLARE, WOUND_LOOKS, WOUND_SHADE, type Woundable, type Wounds, woundsOf, woundUniforms } from './body-wounds.ts';

const FRAME: number = 1 / 60;
const PLAIN: Readonly<Record<'grain' | 'vein', number>> = { grain: 1, vein: 1 };

function body(life: number, alive: boolean = true): { life: number; maxLife: number; alive: boolean } {
  return { life, maxLife: 100, alive };
}

function balanced(source: string): boolean {
  return source.split('(').length === source.split(')').length && source.split('{').length === source.split('}').length;
}

void test('a whole body carries no wounds, a hurt one more the less life it has, and a dead one all of them', (): void => {
  assert.equal(woundsOf(body(100)), 0);
  assert.ok(woundsOf(body(60)) > 0 && woundsOf(body(20)) > woundsOf(body(60)));
  assert.equal(woundsOf(body(0, false)), 1);
  assert.equal(woundsOf({ life: 0, maxLife: 0, alive: true }), 0);
});

void test('wounds open within a few frames of the blow and never in a single one, and close again when it is healed', (): void => {
  const wounds: Wounds = createWounds();
  const monster: { life: number; maxLife: number; alive: boolean } = body(100);
  assert.equal(wounds.of(monster, FRAME), 0);
  monster.life = 30;
  const full: number = woundsOf(monster);
  const first: number = wounds.of(monster, FRAME);
  assert.ok(first > 0 && first < full / 2);
  for (let at: number = 0; at < 1; at += FRAME) wounds.of(monster, FRAME);
  assert.equal(wounds.of(monster, FRAME), full);
  monster.life = 100;
  for (let at: number = 0; at < 1; at += FRAME) wounds.of(monster, FRAME);
  assert.equal(wounds.of(monster, FRAME), 0);
});

void test('a body first seen hurt is drawn hurt from its first frame', (): void => {
  const monster: Woundable = body(40);
  assert.equal(createWounds().of(monster, FRAME), woundsOf(monster));
});

void test('every kind of body has its own wound, only flesh and hide bleed red, and copies differ', (): void => {
  const films: ReadonlySet<string> = new Set<string>(BODY_MATERIALS.map((material: BodyMaterial): string => WOUND_LOOKS[material].film.join()));
  assert.equal(films.size, BODY_MATERIALS.length);
  for (const material of BODY_MATERIALS) {
    const [red, green] = WOUND_LOOKS[material].film;
    assert.equal(red > green * 3, material === 'flesh' || material === 'hide', material);
  }
  assert.notEqual(woundUniforms('flesh', PLAIN).uWoundCore.value.w, woundUniforms('flesh', { grain: 1.1, vein: 1 }).uWoundCore.value.w);
});

void test('an unhurt body skips the wound work, and every number in the shader is a float', (): void => {
  assert.ok(WOUND_SHADE.trim().startsWith('if (uWounds > 0.0) {'));
  assert.ok(balanced(WOUND_SHADE) && balanced(WOUND_DECLARE));
  assert.doesNotMatch(WOUND_SHADE, /(?<![\w.])\d+(?![\w.])/);
  assert.ok(WOUND_SHADE.includes(BODY_WOUNDS.cluster.toFixed(3)));
});

void test('blood stays wet but never mirrors a torch like metal', (): void => {
  for (const material of BODY_MATERIALS) {
    const { rough } = WOUND_LOOKS[material];
    assert.ok(rough > 0.5, material);
  }
});
