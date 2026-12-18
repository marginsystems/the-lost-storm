import raw from '../../data/encounter-looks.json' with { type: 'json' };
import { DEGREES_TO_RADIANS } from '../math.ts';
import { byId, each, fields, flag, numeric, text } from './read.ts';

interface RigFinish {
  readonly id: string;
  readonly zoneLight: boolean;
  readonly fixedYaw: number | null;
}

interface SkillFinish {
  readonly id: string;
  readonly outline: boolean;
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
    outline: source['outline'] !== undefined && flag(source, 'outline', where),
    clockHand: source['clockHand'] !== undefined && flag(source, 'clockHand', where),
  };
}

const source = fields(raw, 'encounterLooks');
export const RIG_FINISHES: ReadonlyMap<string, RigFinish> = byId(each(source['rigs'], 'encounterLooks.rigs', rigFinish), 'encounterLooks.rigs');
export const SKILL_FINISHES: ReadonlyMap<string, SkillFinish> = byId(each(source['skills'], 'encounterLooks.skills', skillFinish), 'encounterLooks.skills');
