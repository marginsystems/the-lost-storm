import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import type { EffectKit } from './effect-kit.ts';
import { createEffectKit, KIT_BUDGETS } from './effect-kit.ts';
import type { BurstOptions, ParticleSystem } from './particles.ts';
import { createShockwave, SHOCKWAVE } from './shockwave.ts';

const QUIET: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };
const COLD_DUST: Color = new Color(0x2a3442);

interface SlamTrace {
  readonly colors: readonly number[];
  readonly flashes: number;
  readonly rising: number;
}

function skillOf(id: string): SkillDef {
  const found: SkillDef | undefined = loadContent().skills.get(id);
  assert.ok(found !== undefined, id);
  return found;
}

function runShockwave(skill: SkillDef, radius: number): SlamTrace {
  const colors: number[] = [];
  let flashes: number = 0;
  let rising: number = 0;
  const kit: EffectKit = createEffectKit(new Group(), QUIET, (): void => void (flashes += 1), () => KIT_BUDGETS.desktop);
  const shockwave = createShockwave({
    add: (): void => {},
    spray: (_x: number, _y: number, _z: number, color: Color, _count: number, options: Partial<BurstOptions>): void => {
      colors.push(color.getHex());
      if ((options.gravity ?? 0) < 0) rising += 1;
    },
    flashLight: (): void => void (flashes += 1),
    shade: (): void => {},
    char: (): void => {},
    kit,
    dust: COLD_DUST,
    scatter: (): void => {},
    density: (): number => 1,
  });
  shockwave(0, 0, radius, new Color(skill.vfx.color), skill);
  return { colors, flashes, rising };
}

void test('fire shockwaves erupt with rising hot embers instead of cold grey dust', (): void => {
  for (const id of ['firewall_slam', 'flashover_burst', 'thunderclap']) {
    const trace: SlamTrace = runShockwave(skillOf(id), 2.5);
    assert.ok(!trace.colors.includes(COLD_DUST.getHex()), `${id} should not spray cold grey dust`);
    assert.ok(trace.colors.includes(SHOCKWAVE.fireHot), `${id} should spray hot embers`);
    assert.ok(trace.rising >= SHOCKWAVE.firePuffs, `${id} should have rising fire plumes`);
    assert.ok(trace.flashes >= 2, `${id} should fire both wave and impact flashes`);
  }
});

void test('non-fire physical shockwaves still slam up dust', (): void => {
  const trace: SlamTrace = runShockwave(skillOf('colossus_slam'), 3);
  assert.ok(trace.colors.includes(COLD_DUST.getHex()));
  assert.equal(trace.rising, 0);
});
