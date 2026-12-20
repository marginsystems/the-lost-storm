import type { MinionDef } from '../content/minion-types.ts';
import type { SkillDef, WeaponKind } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import type { World } from './types.ts';

export interface MinionState {
  readonly id: number;
  readonly def: MinionDef;
  technique?: { readonly kind: WeaponKind } & Pick<MinionDef, 'reach' | 'attackEvery' | 'windup'>;
  readonly ownerId: number;
  readonly companyHome?: string;
  readonly calledBy: string;
  attack: SkillDef;
  baseAttack?: SkillDef;
  weaponBase?: string | null;
  readonly member: number;
  readonly slot: number;
  lifetime: number;
  pos: Vec2;
  facing: number;
  moving: boolean;
  strolling?: boolean;
  age: number;
  timeLeft: number;
  cooldown: number;
  strikeLeft: number;
  actionLeft?: number;
  recalledAt: number | null;
  targetId: number | null;
}

export type MinionOrder =
  | { readonly type: 'hold'; readonly facing: number | null }
  | { readonly type: 'move'; readonly direct?: boolean; readonly to: Vec2; readonly targetId: number | null }
  | { readonly type: 'strike'; readonly targetId: number };

export type MinionBrain = (world: World, minion: MinionState) => MinionOrder | null;
