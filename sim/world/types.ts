import type { MomentDef } from '../content/moment-types.ts';
import type { RankRun } from '../content/rank-types.ts';
import type { ZoneWake } from '../content/story-types.ts';
import type { Content, NpcDef, SkillDef, TalkDef, XpReduction, ZoneDef, ZonePack } from '../content/types.ts';
import type { LootFilter } from '../loot-filter.ts';
import type { Vec2 } from '../math.ts';
import type { GridStamp, NavGrid } from '../nav/grid.ts';
import type { Rng } from '../rng.ts';
import type { ChannelState } from './action-types.ts';
import type { MonsterState, Offence, PlayerState, Team } from './actor-types.ts';
import type { HazardState, ProjectileState, QueuedShot } from './delivery-types.ts';
import type { WorldEvent } from './event-types.ts';
import type { FlashState } from './flash-types.ts';
import type { GlitchState, PathLog } from './glitch-types.ts';
import type { Equipment, GroundItem, ItemInstance } from './item-state.ts';
import type { LedgerState } from './ledger.ts';
import type { MinionBrain, MinionState } from './minion-types.ts';
import type { MomentFigure } from './moment-figure.ts';
import type { TransitState } from './moment-transit.ts';
import type { NpcState } from './npc-types.ts';
import type { PackTimer } from './pack-return.ts';
import type { PortalState } from './portal-types.ts';
import type { RunState, RunTrialState } from './run-types.ts';
import type { Escort, SceneState } from './scene-state.ts';
import type { OpenService } from './service-types.ts';
import type { ShoreState } from './shore-state.ts';
import type { WardState } from './wards.ts';
export type { ActionPhase, ActionState, ChannelState } from './action-types.ts';
export type { BuffState, EmpowerState, PowerState } from './power-types.ts';
export type { AdvanceCommand, AllocateCommand, ChooseChangeCommand, Command, DropCommand, EquipCommand, FlaskCommand, GlitchCommand, GlitchSettingCommand, HeroCommand, HoldCommand, MoveCommand, OpenChest, PickupCommand, ReadCommand, RefundCommand, RespawnChoice, RespawnCommand, RespecCommand, SkillCommand, SlotCommand, SteerCommand, StopCommand, StrikeCommand, TalkCommand, TeleportCommand, TeleportSpotCommand, TradeAction, TradeCommand, TravelCommand, UnequipCommand, UseCommand, WalkCommand } from './command-types.ts';
export type { HazardState, MomentFigure, NpcState, ProjectileState, QueuedShot };
export type { ShoreState };
export type { Equipment, GoldDrop, GroundItem, ItemDrop, ItemInstance, RolledAffix } from './item-state.ts';
export type { Actor, ActorState, AttackIntent, BrandState, BurnState, ComboState, FlaskDose, FlaskState, IdleIntent, Intent, LeechState, MonsterStance, MonsterState, Motion, MoveIntent, Offence, PickupIntent, PlayerState, RecoveryState, TalkIntent, Team, TravelIntent, UseIntent } from './actor-types.ts';
export type { AreaStage, ArmedWhere, NoticeReason, WorldEvent } from './event-types.ts';

export interface DialogueState {
  readonly npcId: number;
  readonly npc: NpcDef;
  readonly talk: TalkDef;
  readonly replay: boolean;
  index: number;
  furthest: number;
}

export interface EchoState {
  readonly fromPulse?: boolean;
  readonly ownerId: number;
  readonly team: Team;
  readonly faction: string | null;
  readonly skill: SkillDef;
  readonly origin: Vec2;
  readonly direction: Vec2;
  readonly target: Vec2 | null;
  readonly damageMin: number;
  readonly damageMax: number;
  readonly damagePercent: number;
  readonly critChance: number;
  readonly critMultiplier: number;
  readonly follows: boolean;
  timeLeft: number;
}

export interface GroundLane {
  readonly pos: Vec2;
  readonly toward: Vec2;
  readonly reach: number;
}

export interface ForkedLane {
  readonly trunkLength: number;
  readonly arms: readonly GroundLane[];
}

export interface AreaState extends GroundLane {
  readonly id: number;
  readonly ownerId: number;
  readonly from: Vec2;
  readonly skill: SkillDef;
  readonly offence: Offence;
  readonly fork?: ForkedLane;
  laidBy?: string;
  timeLeft: number;
  pulseLeft: number;
  pulses: number;
}

export type GuardOutcome = 'open' | 'blocked' | 'broken';

export interface PartyState {
  readonly members: number[];
}

export interface ChaseState {
  mark: Vec2;
  still: number;
}

export type MomentPhase = 'mark' | 'dormant' | 'awake' | 'fading';

export type MomentOutcome = 'faded' | 'played' | 'resolved' | 'expired' | 'left' | 'opened';

export type ChestState = 'none' | 'closed' | 'opening' | 'opened';

export interface MomentState {
  readonly id: number;
  readonly def: MomentDef;
  readonly combat: boolean;
  readonly level: number;
  pos: Vec2;
  phase: MomentPhase;
  timeLeft: number;
  phaseTime: number;
  armed: boolean;
  away: number;
  entered: boolean;
  strayed: number | null;
  loose?: boolean;
  stood?: number;
  beside?: number;
  closest?: number;
  bounty: number;
  full: number;
  reduced: XpReduction | null;
  blocks: GridStamp | null;
  outcome: MomentOutcome | null;
  chest: ChestState;
  readonly figures: MomentFigure[];
  transit: TransitState | null;
}

export interface StartRespawn {
  readonly type: 'start';
}

export interface ExitRespawn {
  readonly type: 'exit';
  readonly exit: string;
}

export interface CheckpointRespawn {
  readonly type: 'checkpoint';
  readonly checkpoint: string;
}

export interface WaypointRespawn {
  readonly type: 'waypoint';
}

export type RespawnPoint = StartRespawn | ExitRespawn | CheckpointRespawn | WaypointRespawn;

export interface VendorStock {
  stock: (ItemInstance | null)[];
  buyback: ItemInstance[];
  stale: boolean;
}

export interface LightSeek {
  readonly away: number;
  readonly lost: number;
  readonly closing: boolean;
  readonly toward: number;
  readonly gained: number;
  readonly aside: number;
}

export interface EncounterState {
  readonly id: string;
  walked: number;
  moving: number;
  neared: boolean;
  approached: boolean;
  pos: Vec2 | null;
  off: number;
  groundId: number | null;
  sought?: boolean;
  seek?: LightSeek;
}

export type WakeBeat = 'stir' | 'front' | 'standing';

export interface WakeState {
  elapsed: number;
  rate: number;
  readonly plan: ZoneWake;
  firstStep?: Vec2;
}

export interface World {
  readonly content: Content;
  zone: ZoneDef;
  grid: NavGrid;
  readonly rng: Rng;
  time: number;
  readonly player: PlayerState;
  readonly heroes: PlayerState[];
  party: PartyState | null;
  setAside: Equipment | null;
  monsters: MonsterState[];
  spawnedPacks: ZonePack[];
  rankRun: RankRun;
  roused: ZonePack[];
  packReturns: PackTimer[];
  cachesOpened: number[];
  npcs: NpcState[];
  dialogue: DialogueState | null;
  projectiles: ProjectileState[];
  shots: QueuedShot[];
  hazards: HazardState[];
  echoes: EchoState[];
  minions: MinionState[];
  minionBrain: MinionBrain | null;
  channels: ChannelState[];
  areas: AreaState[];
  ground: GroundItem[];
  nextId: number;
  nextItemUid: number;
  readonly ledger: LedgerState;
  nextPackId: number;
  surge: number;
  surgeTimer: number | null;
  wake: WakeState | null;
  flash: FlashState;
  shift: Vec2;
  trail: Vec2;
  heading: Vec2;
  voidWalked: number;
  voidWaited: number;
  encounters: EncounterState[];
  shore: ShoreState | null;
  shoreBlocks: GridStamp | null;
  events: WorldEvent[];
  service: OpenService | null;
  lastSaid: Record<string, string>;
  vendors: Record<string, VendorStock>;
  now: number;
  lootFilter: LootFilter;
  porterUntil: number;
  satchel: (ItemInstance | null)[];
  porter: NpcState | null;
  porterNextRoute: number;
  porterTarget: number | null;
  stash: (ItemInstance | null)[];
  purse: number;
  tradeZone: string;
  readonly glitch: GlitchState;
  readonly path: PathLog;
  moments: MomentState[];
  strikeTimer: number;
  strikeMisses: number;
  scene: SceneState | null;
  escort: Escort | null;
  wards: WardState[];
  portal: PortalState | null;
  run: RunState;
  runTrial: RunTrialState | null;
}
