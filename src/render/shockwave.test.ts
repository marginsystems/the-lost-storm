import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import type { SkillDef } from '../../sim/content/types.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { EffectKit } from './effect-kit.ts';
import { createEffectKit, KIT_BUDGETS } from './effect-kit.ts';
import type { ParticleSystem } from './particles.ts';
import { charged, crestShare, createShockwave, SHOCKWAVE, waveShare } from './shockwave.ts';

const QUIET: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };

interface Struck {
  readonly added: number;
  readonly sprays: number;
  readonly strands: number;
}

function strike(struck: SkillDef, radius: number = 4): Struck {
  let added: number = 0;
  let sprays: number = 0;
  const kit: EffectKit = createEffectKit(new Group(), QUIET, (): void => {}, () => KIT_BUDGETS.desktop);
  const shockwave = createShockwave({ add: (): void => void (added += 1), spray: (): void => void (sprays += 1), flashLight: (): void => {}, shade: (): void => {}, char: (): void => {}, kit, dust: new Color() });
  shockwave(0, 0, radius, new Color(0x7fd4ff), struck);
  return { added, sprays, strands: kit.strands.active };
}

function skillOf(id: string): SkillDef {
  const found: SkillDef | undefined = loadContent().skills.get(id);
  assert.ok(found !== undefined, id);
  return found;
}

void test('a shockwave with a lightning look strikes from the sky with strands', (): void => {
  const lit: Struck = strike(skillOf('static_brand_burst'));
  assert.ok(lit.strands > 0);
});

void test('lightning lights the ground in electric blue even when the bolt itself is white, and keeps a colour that is already strong', (): void => {
  const pale: Color = new Color('#e6f3ff');
  const strong: Color = new Color('#ff3010');
  assert.ok(charged(pale).r / charged(pale).b < (pale.r / pale.b) * 0.7);
  assert.ok(Math.abs(charged(strong).r - strong.r) < 0.02);
  assert.deepEqual(charged(new Color(0)).toArray(), [0, 0, 0]);
});

void test('the hot crests of a wave come in only once its front has left the middle', (): void => {
  assert.equal(crestShare(0), 0);
  assert.equal(crestShare(SHOCKWAVE.crestFrom), 0);
  assert.equal(crestShare(SHOCKWAVE.crestFull), 1);
  assert.equal(crestShare(1), 1);
  const half: number = crestShare((SHOCKWAVE.crestFrom + SHOCKWAVE.crestFull) / 2);
  assert.ok(half > 0.4 && half < 0.6);
});

void test('the wave itself stays dark while it is still a disc under the hero, and is full once it has opened', (): void => {
  assert.equal(waveShare(0), 0);
  assert.equal(waveShare(SHOCKWAVE.waveFrom), 0);
  assert.equal(waveShare(SHOCKWAVE.waveFull), 1);
  assert.ok(waveShare(SHOCKWAVE.waveFull) > crestShare(SHOCKWAVE.waveFull), 'the wave leads, its hot crests follow');
});

void test('a small lightning strike is a ragged burst of light with forks, and never closes into a ring of crests', (): void => {
  const small: Struck = strike(skillOf('thunderhead'), 2.6);
  const wide: Struck = strike(skillOf('thunderhead'), 7);
  assert.equal(small.added, wide.added - 1);
  assert.equal(small.strands, wide.strands);
  assert.ok(small.strands > 1);
});

void test('a shockwave with no lightning slams up dust and draws neither a strike in the sky nor hot crests', (): void => {
  const lit: Struck = strike(skillOf('static_brand_burst'));
  const plain: Struck = strike(skillOf('colossus_slam'));
  assert.equal(plain.strands, 0);
  assert.equal(lit.added, plain.added + 1);
  assert.equal(plain.sprays - lit.sprays, SHOCKWAVE.slamPuffs);
});
