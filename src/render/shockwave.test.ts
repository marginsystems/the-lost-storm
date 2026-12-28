import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group, Vector3 } from 'three';
import type { SkillDef } from '../../sim/content/types.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { EffectKit } from './effect-kit.ts';
import { createEffectKit, KIT_BUDGETS } from './effect-kit.ts';
import type { ParticleSystem } from './particles.ts';
import { charged, createShockwave, landingSparks, SHOCKWAVE, waveShare } from './shockwave.ts';
import { createSlamTongues } from './slam-tongues.ts';

void test('a wet slam scatters steel at the settled weapon tip and falls back for a raised or missing weapon', (): void => {
  const hits: Vector3[] = [];
  const weapon: Vector3 = new Vector3(3, 6, 4);
  const sparks = landingSparks((id: number): Vector3 | null => id === 2 ? weapon : null, (x: number, y: number, z: number): void => {
    hits.push(new Vector3(x, y, z));
  });
  sparks.contact(2, 1, 1, new Color());
  weapon.y = 2.02;
  sparks.emit(2);
  sparks.emit(2);
  sparks.contact(2, 0, 0, new Color());
  sparks.clear();
  sparks.contact(2, 1, 2, new Color());
  sparks.contact(4, 3, 1, new Color());
  weapon.y = 5;
  sparks.emit(2);
  assert.deepEqual(hits, [new Vector3(3, SHOCKWAVE.scrape, 4), new Vector3(1, SHOCKWAVE.splashLift, 2), new Vector3(3, SHOCKWAVE.splashLift, 1)]);
});

const QUIET: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };

const TONGUES: number = createSlamTongues(new Color(), 4, 0).meshes.length;

interface Struck {
  readonly added: number;
  readonly sprays: number;
  readonly strands: number;
}

function strike(struck: SkillDef, radius: number = 4): Struck {
  let added: number = 0;
  let sprays: number = 0;
  const kit: EffectKit = createEffectKit(new Group(), QUIET, (): void => {}, () => KIT_BUDGETS.desktop);
  const shockwave = createShockwave({ add: (): void => void (added += 1), spray: (): void => void (sprays += 1), flashLight: (): void => {}, shade: (): void => {}, char: (): void => {}, kit, dust: new Color(), scatter: (): void => {}, density: (): number => 1 });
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

void test('the light of a slam stays dark while it is still a disc under the hero, and is full once it has opened', (): void => {
  assert.equal(waveShare(0), 0);
  assert.equal(waveShare(SHOCKWAVE.waveFrom), 0);
  assert.equal(waveShare(SHOCKWAVE.waveFull), 1);
});

void test('a small lightning strike is a ragged burst of light with forks, and only a wide one throws out tongues', (): void => {
  const small: Struck = strike(skillOf('thunderhead'), 2.6);
  const wide: Struck = strike(skillOf('thunderhead'), 7);
  assert.equal(wide.added - small.added, TONGUES);
  assert.equal(small.strands, wide.strands);
  assert.ok(small.strands > 1);
});

void test('a shockwave with no lightning slams up dust and draws neither a strike in the sky nor tongues of light', (): void => {
  const lit: Struck = strike(skillOf('static_brand_burst'));
  const plain: Struck = strike(skillOf('colossus_slam'));
  assert.equal(plain.strands, 0);
  assert.equal(lit.added, plain.added + TONGUES);
  assert.equal(plain.sprays - lit.sprays, SHOCKWAVE.slamPuffs);
});

void test('a wide fire slam throws tongues of flame, and a small one is a single burst', (): void => {
  const wide: Struck = strike(skillOf('thunderclap'), 4.6);
  const small: Struck = strike(skillOf('thunderclap'), 0.6);
  assert.equal(wide.strands, 0);
  assert.equal(wide.added - small.added, TONGUES);
});
