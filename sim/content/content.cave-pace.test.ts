import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import type { Content, MonsterDef, SkillDef } from './types.ts';

const CAVES: readonly string[] = ['under_hall', 'under_hall_2', 'under_hall_3'];
const YARDSTICK: string = 'timekeeper_marshal';
const content: Content = loadContent();

function perSecond(def: MonsterDef): number {
  const skill: SkillDef = must(content.skills.get(def.skill), def.skill);
  const share: number = skill.damage.weaponPercent;
  return skill.cooldown > 0 ? (((def.damageMin + def.damageMax) / 2) * share) / skill.cooldown : 0;
}

function standingIn(zone: string): readonly MonsterDef[] {
  const ids: ReadonlySet<string> = new Set<string>(must(content.zones.get(zone), zone).packs.flatMap((pack): string[] => pack.members.map((member): string => member.monster)));
  return [...ids].map((id: string): MonsterDef => must(content.monsters.get(id), id)).filter((def: MonsterDef): boolean => !def.boss);
}

void test('no common enemy of the first caves strikes harder over time than a marshal of the Timekeepers of the same level', (): void => {
  const most: number = perSecond(must(content.monsters.get(YARDSTICK), YARDSTICK));
  for (const zone of CAVES) {
    const met: readonly MonsterDef[] = standingIn(zone);
    assert.ok(met.length > 0, zone);
    for (const def of met) assert.ok(perSecond(def) <= most, `${def.id} in ${zone} deals ${(perSecond(def) / most).toFixed(2)} times what a marshal of its level does`);
  }
});
