import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { must } from '../../test/support.ts';
import { createEffectKit, KIT_BUDGETS, type EffectKit } from './effect-kit.ts';
import type { ParticleSystem } from './particles.ts';
import { createStormBolts, missed } from './storm-bolts.ts';

const QUIET: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };
const POINTS: readonly Vec2[] = [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 4, z: 1 }];

function strandsOfChain(skill: SkillDef): { readonly strands: number; readonly lines: number } {
  let lines: number = 0;
  const kit: EffectKit = createEffectKit(new Group(), QUIET, (): void => {}, () => KIT_BUDGETS.desktop);
  const bolts = createStormBolts({ add: (): void => void (lines += 1), spray: (): void => {}, flashLight: (): void => {}, colorOf: (hex: string): Color => new Color(hex), kit });
  bolts.chain({ type: 'chain', actorId: 1, team: 'player', skill, points: POINTS });
  return { strands: kit.strands.active, lines };
}

void test('a chain with a lightning look throws strands, and one without falls back to a line for each link', (): void => {
  const skill: SkillDef = must([...loadContent().skills.values()].find((entry: SkillDef): boolean => entry.delivery.type === 'chain' && entry.vfx.lightning !== null && entry.vfx.punch === null), 'a lightning chain');
  const lit = strandsOfChain(skill);
  assert.ok(lit.strands >= POINTS.length - 1);
  assert.equal(lit.lines, 0);
  const plain = strandsOfChain({ ...skill, vfx: { ...skill.vfx, lightning: null } });
  assert.equal(plain.strands, 0);
  assert.equal(plain.lines, POINTS.length - 1);
});

void test('a strike that hit nothing lands softer', (): void => {
  const impact = { sparks: 10, flash: 20 };
  assert.equal(missed(impact, 1), impact);
  assert.deepEqual(missed(impact, 0), { sparks: 4, flash: 8 });
});
