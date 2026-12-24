import type { Object3D } from 'three';
import { Color } from 'three';
import type { BossPhase, BossSkill } from '../../sim/content/boss-types.ts';
import { MONSTER_FINISHES, SKILL_FINISHES } from '../../sim/content/encounter-looks.ts';
import type { Content, MonsterDef, ZoneDef } from '../../sim/content/types.ts';
import { quarterHand } from './quarter-hand.ts';
import type { ZoneBody } from './zone-bodies.ts';
import { zoneBodies } from './zone-bodies.ts';

type SkillSlot = string | null;

function phaseSkills(phase: BossPhase): readonly SkillSlot[] {
  return [...phase.skills.map((entry: BossSkill): string => entry.skill), ...phase.measure, phase.opener, phase.support];
}

export function throwsHands(def: MonsterDef): boolean {
  if (MONSTER_FINISHES.get(def.id)?.clockHand === true) return true;
  return [def.skill, def.support, def.deathSkill, ...(def.boss?.phases ?? []).flatMap(phaseSkills)].some((id: SkillSlot): boolean => id !== null && SKILL_FINISHES.get(id)?.clockHand === true);
}

export function handStandIns(content: Content, zone: ZoneDef): Object3D[] {
  const thrown: ZoneBody | undefined = [...zoneBodies(content, zone).values()].find((body: ZoneBody): boolean => throwsHands(body.def));
  return thrown === undefined ? [] : [quarterHand(new Color(thrown.def.color))];
}
