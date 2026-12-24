import raw from '../../data/encounter-looks.json' with { type: 'json' };
import { DEGREES_TO_RADIANS } from '../math.ts';
import { byId, colour, each, fields, flag, numeric, text } from './read.ts';

interface RigFinish {
  readonly id: string;
  readonly zoneLight: boolean;
  readonly fixedYaw: number | null;
}

interface SkillFinish {
  readonly id: string;
  readonly outline: boolean;
  readonly hourMarks: boolean;
  readonly clockHand: boolean;
}

function rigFinish(value: unknown, where: string): RigFinish {
  const source = fields(value, where);
  return {
    id: text(source, 'id', where),
    zoneLight: source['zoneLight'] !== undefined && flag(source, 'zoneLight', where),
    fixedYaw: source['fixedYawDegrees'] === undefined ? null : numeric(source, 'fixedYawDegrees', where) * DEGREES_TO_RADIANS,
  };
}

function skillFinish(value: unknown, where: string): SkillFinish {
  const source = fields(value, where);
  return {
    id: text(source, 'id', where),
    hourMarks: source['hourMarks'] !== undefined && flag(source, 'hourMarks', where),
    outline: source['outline'] !== undefined && flag(source, 'outline', where),
    clockHand: source['clockHand'] !== undefined && flag(source, 'clockHand', where),
  };
}

export interface MonsterFinish {
  readonly id: string;
  readonly zoneLight: boolean;
  readonly clockHand: boolean;
  readonly blowsOnly: boolean;
  readonly danger: string;
  readonly echo: string;
  readonly slow: string;
}

function monsterFinish(value: unknown, where: string): MonsterFinish {
  const source = fields(value, where);
  return {
    id: text(source, 'id', where),
    zoneLight: source['zoneLight'] !== undefined && flag(source, 'zoneLight', where),
    clockHand: source['clockHand'] !== undefined && flag(source, 'clockHand', where),
    blowsOnly: source['blowsOnly'] !== undefined && flag(source, 'blowsOnly', where),
    danger: colour(source, 'danger', where),
    echo: colour(source, 'echo', where),
    slow: colour(source, source['slow'] === undefined ? 'danger' : 'slow', where),
  };
}

const source = fields(raw, 'encounterLooks');
export const RIG_FINISHES: ReadonlyMap<string, RigFinish> = byId(each(source['rigs'], 'encounterLooks.rigs', rigFinish), 'encounterLooks.rigs');
export const SKILL_FINISHES: ReadonlyMap<string, SkillFinish> = byId(each(source['skills'], 'encounterLooks.skills', skillFinish), 'encounterLooks.skills');
export const MONSTER_FINISHES: ReadonlyMap<string, MonsterFinish> = byId(each(source['monsters'], 'encounterLooks.monsters', monsterFinish), 'encounterLooks.monsters');
