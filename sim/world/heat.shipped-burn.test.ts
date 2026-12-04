import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, SkillDef, SurfaceDef, SurfaceHeat } from '../content/types.ts';

const content: Content = loadContent();

function lifePerSecond(surfaceId: string, life: number): number {
  const surface: SurfaceDef = must(content.surfaces.get(surfaceId), surfaceId);
  const heat: SurfaceHeat = must(surface.heat ?? undefined, `${surfaceId} heat`);
  const skill: SkillDef = must(content.skills.get(heat.skill), heat.skill);
  const burn = must(skill.burn ?? undefined, `${heat.skill} burn`);
  const perTick: number = Math.max(1, Math.round(life * heat.lifeShare * burn.share));
  return perTick / burn.tick / life;
}

void test('a new hero on molten ground loses at least 18% of their life every second, at the lava edge 54%, and on a vent 6%', (): void => {
  const life: number = content.player.baseStats.maxLife;
  assert.ok(lifePerSecond('molten', life) >= 0.18, `molten ${lifePerSecond('molten', life)}`);
  assert.ok(lifePerSecond('lava', life) >= 0.54, `lava ${lifePerSecond('lava', life)}`);
  assert.ok(lifePerSecond('vent_ground', life) >= 0.06, `vent ${lifePerSecond('vent_ground', life)}`);
});

void test('molten ground still takes at least 17% of a hero\'s life every second as their life grows', (): void => {
  for (let life: number = content.player.baseStats.maxLife; life <= 500; life += 12) {
    assert.ok(lifePerSecond('molten', life) >= 0.17, `molten at ${life} life ${lifePerSecond('molten', life)}`);
  }
});

void test('the burning ground monsters leave behind hits for at least 24% of their weapon and burns for 15% of that', (): void => {
  for (const id of ['cinder_patch', 'alpha_patch', 'smouldering_wake']) {
    const skill: SkillDef = must(content.skills.get(id), id);
    assert.ok(skill.damage.weaponPercent >= 0.24, `${id} weapon ${skill.damage.weaponPercent}`);
    assert.ok((skill.burn?.share ?? 0) >= 0.15, `${id} burn share`);
  }
});
