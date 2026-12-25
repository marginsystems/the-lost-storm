import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import type { EffectKit } from './effect-kit.ts';
import { createEffectKit, KIT_BUDGETS } from './effect-kit.ts';
import type { BurstOptions, ParticleSystem } from './particles.ts';
import { createStormEffects } from './storm-effects.ts';

const QUIET: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };

interface BlinkTrace {
  readonly added: number;
  readonly objects: number;
  readonly sprays: readonly { readonly color: Color; readonly options: Partial<BurstOptions> }[];
  readonly rings: number;
  readonly flashes: number;
  readonly strands: number;
}

function skillOf(id: string): SkillDef {
  const found: SkillDef | undefined = loadContent().skills.get(id);
  assert.ok(found !== undefined, id);
  return found;
}

function runBlink(skill: SkillDef): BlinkTrace {
  let added: number = 0;
  let objects: number = 0;
  let rings: number = 0;
  let flashes: number = 0;
  const sprays: { readonly color: Color; readonly options: Partial<BurstOptions> }[] = [];
  const kit: EffectKit = createEffectKit(new Group(), QUIET, (): void => void (flashes += 1), () => KIT_BUDGETS.desktop);
  const storm = createStormEffects({
    add: (): void => void (added += 1),
    spray: (_x: number, _y: number, _z: number, color: Color, _count: number, options: Partial<BurstOptions>): void => void sprays.push({ color: color.clone(), options }),
    flame: (): void => {},
    embers: (): void => {},
    ring: (): void => void (rings += 1),
    burst: (): void => {},
    flashLight: (): void => void (flashes += 1),
    colorOf: (hex: string): Color => new Color(hex),
    kit,
    addObject: (): void => void (objects += 1),
    trauma: (): void => {},
  });
  const baseObjects: number = objects;
  storm.handle({ type: 'blink', actorId: 1, from: { x: 0, z: 0 }, to: { x: 5, z: 0 }, skill });
  return { added, objects: objects - baseObjects, sprays, rings, flashes, strands: kit.strands.active };
}

void test('Flicker blinks with rising fire and embers instead of a dark shade pool', (): void => {
  const trace: BlinkTrace = runBlink(skillOf('dodge_roll_flicker'));
  assert.equal(trace.added, 0);
  assert.equal(trace.objects, 0);
  assert.equal(trace.rings, 1);
  assert.ok(trace.flashes >= 1);
  assert.ok(trace.sprays.length >= 4);
  assert.ok(trace.sprays.every((entry): boolean => (entry.options.gravity ?? 0) < 0));
});

void test('Thunder Leap blinks with forked lightning and a landing storm strike instead of grey mist', (): void => {
  const trace: BlinkTrace = runBlink(skillOf('thunderhead_leap'));
  assert.equal(trace.added, 0);
  assert.equal(trace.rings, 1);
  assert.ok(trace.strands >= 2);
  assert.ok(trace.flashes >= 1);
  const mistHex: number = 0xc9d6e2;
  assert.ok(trace.sprays.every((entry): boolean => entry.color.getHex() !== mistHex));
});

void test('every blink skill has a real fire, shadow, or lightning look instead of the legacy flat streak', (): void => {
  for (const skill of loadContent().skills.values()) {
    if (skill.delivery.type !== 'blink') continue;
    const upgraded: boolean = skill.vfx.shadow !== null || skill.vfx.lightning !== null || skill.vfx.style === 'fire';
    assert.ok(upgraded, `${skill.id} should not fall back to the legacy blink streak`);
  }
});
