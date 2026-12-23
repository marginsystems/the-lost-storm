import { choice, ContentError, fields, flag, isFields, numeric, text, textList } from '../../sim/content/read.ts';
import type { Fields } from '../../sim/content/read.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import type { ItemSlot } from '../../sim/content/types.ts';
import { readBuild } from '../../sim/rl/build.ts';
import type { Equipment } from '../../sim/world/types.ts';
import type { Candidate } from './search-build.ts';
import { POLICIES } from './search-fight.ts';
import type { Fight, Policy } from './search-fight.ts';

export interface FightJob {
  readonly level: number;
  readonly candidate: Candidate;
  readonly seed: number;
  readonly pack: boolean;
  readonly policy: Policy;
}

function isGear(value: unknown): value is Equipment {
  return isFields(value) && ITEM_SLOTS.every((slot: ItemSlot): boolean => {
    const piece: unknown = value[slot];
    return piece === null || (isFields(piece) && typeof piece['uid'] === 'number' && typeof piece['base'] === 'string');
  });
}

function readCandidate(value: unknown, where: string): Candidate {
  const source: Fields = fields(value, where);
  const gear: unknown = source['gear'];
  if (!isGear(gear)) throw new ContentError(`${where}.gear`, 'expected an item or null in every slot');
  return { build: readBuild(source['build'], `${where}.build`), gear };
}

export function readFight(value: unknown): Fight {
  const where: string = 'fight';
  const source: Fields = fields(value, where);
  return {
    policy: choice(source, 'policy', POLICIES, where),
    monster: text(source, 'monster', where),
    seed: numeric(source, 'seed', where),
    clear: flag(source, 'clear', where),
    seconds: numeric(source, 'seconds', where),
    remainingLife: numeric(source, 'remainingLife', where),
    mana: numeric(source, 'mana', where),
    damage: numeric(source, 'damage', where),
    targetLife: numeric(source, 'targetLife', where),
    rate: numeric(source, 'rate', where),
    casts: textList(source, 'casts', where),
    score: numeric(source, 'score', where),
  };
}

export function readFightJob(value: unknown): FightJob {
  const where: string = 'job';
  const source: Fields = fields(value, where);
  return {
    level: numeric(source, 'level', where),
    candidate: readCandidate(source['candidate'], `${where}.candidate`),
    seed: numeric(source, 'seed', where),
    pack: flag(source, 'pack', where),
    policy: choice(source, 'policy', POLICIES, where),
  };
}
