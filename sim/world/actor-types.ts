import type { Companion } from '../company.ts';
import type { HeroAppearance } from '../appearance.ts';
import type { FlaskDef } from '../content/flasks.ts';
import type { MonsterDef, SkillDef, StatBlock } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import type { Tally } from '../tally.ts';
import type { ActionState } from './action-types.ts';
import type { OpenChest } from './command-types.ts';
import type { DeathState } from './death.ts';
import type { Equipment, ItemInstance } from './item-state.ts';
import type { MomentumState } from './momentum-types.ts';
import type { PivotState } from './pivot.ts';
import type { PortalChannelIntent, PortalIntent } from './portal-types.ts';
import type { PowerState } from './power-types.ts';
import type { PressBuffer } from './press-buffer.ts';
import type { TailwindState } from './tailwind-types.ts';
import type { ChaseState, RespawnPoint } from './types.ts';
import type { UnisonState } from './unison-types.ts';

export interface Offence {
  readonly companion?: Companion;
  readonly sourceId: number;
  readonly team: Team;
  readonly faction: string | null;
  readonly damageMin: number;
  readonly damageMax: number;
  readonly damagePercent: number;
  readonly critChance: number;
  readonly critMultiplier: number;
  readonly from?: Vec2;
}

export interface BurnState {
  readonly source: string;
  readonly skill: SkillDef;
  readonly offence: Offence;
  perTick: number;
  tickLeft: number;
  ticksLeft: number;
}

export interface BrandState {
  readonly source: string;
  readonly burst: SkillDef;
  readonly offence: Offence;
  timeLeft: number;
}

export interface FlaskDose {
  readonly rate: number;
  timeLeft: number;
}

export interface FlaskState {
  def: FlaskDef;
  tier: number;
  charges: number;
  cooldown: number;
  doses: FlaskDose[];
}

export interface ComboState {
  readonly skill: string;
  readonly hits: number;
  timeLeft: number;
}

export type Motion = 'still' | 'stride' | 'knocked' | 'pulled' | 'dash' | 'lunge' | 'rising';

export interface ActorState {
  leech: LeechState;
  readonly id: number;
  pos: Vec2;
  facing: number;
  knock: Vec2;
  readonly radius: number;
  life: number;
  maxLife: number;
  action: ActionState | null;
  pivot: PivotState | null;
  cooldowns: Record<string, number>;
  stagger: number;
  interrupts: number;
  combo: ComboState | null;
  root: number;
  rootGrace: number;
  knockGrace: number;
  tempo: number;
  tempoTime: number;
  brand: BrandState | null;
  burn: BurnState | null;
  alive: boolean;
  deadTime: number;
  moving: boolean;
  motion: Motion;
  gait: number;
}

export interface IdleIntent {
  readonly type: 'idle';
}

export interface MoveIntent {
  readonly type: 'move';
  readonly dest: Vec2;
}

export interface AttackIntent {
  readonly type: 'attack';
  readonly slot: number;
  readonly targetId: number;
}

export interface PickupIntent {
  readonly type: 'pickup';
  readonly groundId: number;
}

export interface TravelIntent {
  readonly type: 'travel';
  readonly exit: string;
}

export interface TalkIntent {
  readonly type: 'talk';
  readonly npcId: number;
}

export interface UseIntent {
  readonly type: 'use';
  readonly prop: number;
}

export type Intent = IdleIntent | MoveIntent | AttackIntent | PickupIntent | TravelIntent | TalkIntent | UseIntent | OpenChest | PortalChannelIntent | PortalIntent;

export interface PlayerState extends ActorState {
  scriptedPace?: boolean;
  readonly kind: 'player';
  party: number;
  hero: string;
  appearance?: HeroAppearance;
  wielding: string | null;
  mana: number;
  stats: StatBlock;
  bar: (string | null)[];
  skills: (SkillDef | null)[];
  level: number;
  xp: number;
  gold: number;
  skillPoints: number;
  allocated: string[];
  changes: Record<string, string>;
  learned: string[];
  grantsTaken: string[];
  freeReset: boolean;
  company: Companion[];
  inventory: (ItemInstance | null)[];
  equipped: Equipment;
  intent: Intent;
  path: Vec2[];
  repathTimer: number;
  buffered: PressBuffer;
  held: number[];
  invulnerable: number;
  stridePhase: number;
  strideGait: number;
  walked: Vec2;
  chase: ChaseState;
  kills: number;
  tally: Tally;
  flasks: FlaskState[];
  powers: PowerState;
  momentum: MomentumState;
  death: DeathState | null;
  respawn: RespawnPoint;
  tailwind: TailwindState;
  quests: Record<string, number>;
  flags: Record<string, string>;
  waypoints: string[];
  visited: string[];
  heard: string[];
  explored: Record<string, Uint8Array>;
  exploredRevision: number;
}

export type MonsterStance = 'approach' | 'engage' | 'hold' | 'retreat';

export interface MonsterState extends ActorState {
  readonly kind: 'monster';
  readonly def: MonsterDef;
  readonly level: number;
  readonly packId: number;
  readonly damageMin: number;
  readonly damageMax: number;
  patrol?: { readonly end: Vec2; outward: boolean };
  readonly home: Vec2;
  strafeSign: number;
  aggro: boolean;
  path: Vec2[];
  repathTimer: number;
  stranded: number;
  stance: MonsterStance;
  blindTime: number;
  stuckTime: number;
  restTime: number;
  stalledFor: number | null;
  calm: number;
  lastPos: Vec2;
  lastTravel: number;
  spawnTime: number;
  phase: number;
  nextSkill: SkillDef | null;
  measureStep: number;
  beatAt: number;
  sealed: boolean;
  openUntil: number;
  strikeReady: number;
  held: boolean;
  yielded: boolean;
  credited: readonly number[];
  readonly summonerId: number | null;
  summonTimer: number;
  summoned?: number;
  trailFrom: Vec2;
  foeId: number | null;
  readonly revived: boolean;
  leashTime: number;
  returning: boolean;
  unison: UnisonState;
  recovery: RecoveryState;
}

export interface LeechState {
  at: number;
  taken: number;
}

export interface RecoveryState {
  buildup: number;
  resistance: number;
  guard: number;
  strain: number;
  unbroken: number;
  stunned: number;
  guardOpen?: number;
}

export type Actor = PlayerState | MonsterState;

export type Team = 'player' | 'monster';
