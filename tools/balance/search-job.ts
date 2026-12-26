import { choice, ContentError, fields, flag, isFields, numeric, text, textList } from '../../sim/content/read.ts';
import type { Fields } from '../../sim/content/read.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import type { ItemSlot } from '../../sim/content/types.ts';
import { readBuild } from '../../sim/rl/build.ts';
import type { Equipment } from '../../sim/world/types.ts';
import type { Candidate } from './search-build.ts';
import { ENCOUNTERS, POLICIES } from './search-fight.ts';
import type { Encounter, Fight, Policy } from './search-fight.ts';

export interface FightJob {
  readonly level: number;
  readonly candidate: Candidate;
  readonly seed: number;
  readonly pack: boolean;
  readonly encounter?: Encounter;
  readonly policy: Policy;
}

export interface FightMessage {
  readonly index: number;
  readonly job: FightJob;
}

export interface FoughtMessage {
  readonly index: number;
  readonly fight: Fight;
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

function readFight(value: unknown, where: string): Fight {
  const source: Fields = fields(value, where);
  return {
    policy: choice(source, 'policy', POLICIES, where),
    monster: text(source, 'monster', where),
    seed: numeric(source, 'seed', where),
    clear: flag(source, 'clear', where),
    seconds: numeric(source, 'seconds', where),
    remainingLife: numeric(source, 'remainingLife', where),
    incoming: numeric(source, 'incoming', where),
    enemyCasts: numeric(source, 'enemyCasts', where),
    flaskUses: numeric(source, 'flaskUses', where),
    mana: numeric(source, 'mana', where),
    damage: numeric(source, 'damage', where),
    targetLife: numeric(source, 'targetLife', where),
    rate: numeric(source, 'rate', where),
    casts: textList(source, 'casts', where),
    score: numeric(source, 'score', where),
  };
}

export function readFightMessage(value: unknown): FightMessage {
  const source: Fields = fields(value, 'message');
  const job: Fields = fields(source['job'], 'message.job');
  return {
    index: numeric(source, 'index', 'message'),
    job: {
      level: numeric(job, 'level', 'job'),
      candidate: readCandidate(job['candidate'], 'job.candidate'),
      seed: numeric(job, 'seed', 'job'),
      pack: flag(job, 'pack', 'job'),
      ...(job['encounter'] === undefined ? {} : { encounter: choice(job, 'encounter', ENCOUNTERS, 'job') }),
      policy: choice(job, 'policy', POLICIES, 'job'),
    },
  };
}

export function readFoughtMessage(value: unknown): FoughtMessage {
  const source: Fields = fields(value, 'message');
  return { index: numeric(source, 'index', 'message'), fight: readFight(source['fight'], 'message.fight') };
}
