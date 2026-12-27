import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import type { WorldEvent } from '../../sim/world/types.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { offset, run, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { bladeTint, createBladeTrail } from './blade-trail.ts';
import { groundLightMaterial } from './ground-light.ts';
import { createHitBurst, HIT_BURST } from './hit-burst.ts';
import type { Mote } from './hit-matter.ts';
import { TAIL_FRAGMENT } from './shot-bodies.ts';
import { createSpellDebris, SPELL_DEBRIS } from './spell-debris.ts';

const AT = { x: 9, z: 18 } as const;
const AIM = { x: 1, z: 0 } as const;
const ROLL = (): number => 0.5;

function slam(id: string): Extract<WorldEvent, { type: 'skill_impact' }> {
  return { type: 'skill_impact', skill: shapeSkill(id), origin: AT, direction: AIM, actorId: 1, hits: 1, echo: false, team: 'player' };
}

function strike(id: string): Extract<WorldEvent, { type: 'damage' }> {
  return { type: 'damage', skill: shapeSkill(id), pos: AT, direction: AIM, targetId: 7, sourceId: 1, targetTeam: 'monster', amount: 75, killed: false, crit: false, burn: false, shoveGraced: false };
}

function pieces(events: readonly WorldEvent[], density: number = 1): Mote[] {
  const result: Mote[] = [];
  createSpellDebris((_x: number, _z: number, batch: readonly Mote[]): void => {
    for (const mote of batch) result.push({ ...mote });
  }, ROLL)(events, density);
  return result;
}

void test('a hot slam and a frost nova shed different facets, quick sparks and slower suspended ash', (): void => {
  for (const [id, palette] of [['thunderclap', SPELL_DEBRIS.fire], ['monolith_hush', SPELL_DEBRIS.ice]] as const) {
    const all: Mote[] = pieces([slam(id)]);
    const haze = all.filter((m: Mote): boolean => m.kind === 'puff');
    const rays = all.filter((m: Mote): boolean => m.kind === 'streak' && m.cover === 0);
    const chips = all.filter((m: Mote): boolean => m.kind === 'streak' && m.cover > 0);
    assert.ok(haze.length > 0 && rays.length > 0 && chips.length > 0);
    assert.ok(chips.every((m: Mote): boolean => m.stretch <= HIT_BURST.chipStretch && m.color === palette.chip));
    assert.ok(rays.every((m: Mote): boolean => m.stretch > HIT_BURST.chipStretch && m.color === palette.ray));
    assert.ok(Math.min(...haze.map((m: Mote): number => m.life)) > Math.max(...rays.map((m: Mote): number => m.life)));
    assert.ok(all.every((m: Mote): boolean => m.vx * (m.x - AT.x) + m.vz * (m.z - AT.z) > 0));
  }
});

void test('a fire bed throws hot flecks once when it opens, with no debris during the burn', (): void => {
  const world = shapeArena(['fire_burst']);
  const events = run(world, 0.8, [{ type: 'skill', slot: 0, aim: offset(3, 0), targetId: null }]);
  assert.ok(pieces(events).some((m: Mote): boolean => m.color === SPELL_DEBRIS.fire.chip));
  assert.equal(pieces(run(world, 1.1)).length, 0);
});

void test('a bolt or blade showers the struck side only, independent of launch, ticks and repeated slams', (): void => {
  for (const [id, tint] of [['storm_bolt', SPELL_DEBRIS.storm], ['cleave', SPELL_DEBRIS.steel], ['ledger_line', SPELL_DEBRIS.ice]] as const) {
    const motes: Mote[] = pieces([strike(id)]);
    assert.ok(motes.some((m: Mote): boolean => m.color === tint.ray));
    assert.ok(motes.every((m: Mote): boolean => m.x === AT.x && m.z === AT.z && m.vx > 0));
    assert.deepEqual(pieces([slam(id), { ...strike(id), burn: true }]), []);
  }
  assert.deepEqual(pieces([{ ...slam('thunderclap'), echo: true }, { ...slam('thunderclap'), fromPulse: true }]), []);
});

void test('a crowded volley stays in the hit batch and respects the detail setting', (): void => {
  const events: WorldEvent[] = Array.from({ length: 40 }, (): WorldEvent => slam('thunderclap'));
  assert.equal(pieces(events).length, SPELL_DEBRIS.budget);
  assert.equal(pieces(events, 0.5).length, SPELL_DEBRIS.budget / 2);
  assert.equal(pieces(events, 0).length, 0);
  const group: Group = new Group();
  const hits = createHitBurst(group);
  const debris = createSpellDebris(hits.scatter, ROLL);
  debris(events, 1);
  assert.equal(group.children.length, 1);
  assert.ok(hits.mesh.visible);
  hits.update(1);
  assert.equal(hits.mesh.visible, false);
});

void test('gilt follows a neutral weapon without bleaching saturated skills or changing the source colour', (): void => {
  const blue = new Color('#207fbf');
  const pale = new Color('#d6ecff');
  const target = new Color();
  bladeTint(pale, target);
  assert.ok(target.r > target.g && target.g > target.b);
  assert.equal(pale.getHex(), 0xd6ecff);
  bladeTint(blue, blue);
  assert.equal(blue.getHex(), 0x207fbf);
  const dim = new Color(0.28, 0.28, 0.28);
  bladeTint(dim, dim);
  assert.ok(Math.abs(dim.r - 0.28) < 1e-6 && dim.b < dim.r);
});

void test('spell fractures use the same shader as quiet ground and remain off by default', (): void => {
  const form = { kind: 'round', radius: 3, inner: 0, arc: 2 * Math.PI } as const;
  const look = { fill: 0.6, band: 0, width: 0.5, wobble: 0.2 } as const;
  const quiet = groundLightMaterial(new Color(), form, look, 'light');
  const hot = groundLightMaterial(new Color(), form, { ...look, fractures: 1.3 }, 'light');
  assert.equal(quiet.fragmentShader, hot.fragmentShader);
  assert.equal(quiet.uniforms['uFractures']?.value, 0);
  assert.equal(hot.uniforms['uFractures']?.value, 1.3);
  const trail = createBladeTrail();
  for (const shader of [hot.fragmentShader, trail.mesh.material.fragmentShader, TAIL_FRAGMENT]) assert.deepEqual(unsafeGlsl(shader), []);
  trail.dispose();
  quiet.dispose();
  hot.dispose();
});
