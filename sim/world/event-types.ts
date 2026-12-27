import type { FlaskResource } from '../content/flasks.ts';
import type { LineDef, SkillDef, XpReduction } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import type { Team } from './actor-types.ts';
import type { HazardState, ProjectileState } from './delivery-types.ts';
import type { GlitchEvent, PathAct } from './glitch-types.ts';
import type { GroundItem } from './item-state.ts';
import type { PortalStage } from './portal-types.ts';
import type { HoardLoss, RunEnd, RunPin } from './run-types.ts';
import type { ItemPlace } from './service-types.ts';
import type { TailwindEnd } from './tailwind-types.ts';
import type { AreaState, MomentOutcome, MomentState, WakeBeat } from './types.ts';
import type { UnisonEvent } from './unison-types.ts';

export type AreaStage = 'start' | 'pulse' | 'end';

export type ArmedWhere = 'hand' | 'bag' | 'ground';

export type NoticeReason = 'wrong_weapon' | 'wall_full' | 'no_mana' | 'on_cooldown' | 'inventory_full' | 'flask_empty' | 'life_full' | 'mana_full' | 'no_gold' | 'stash_full' | 'legendary_limit' | 'portal_town' | 'portal_boss' | 'run_refused' | 'run_level' | 'unidentified' | 'duel_gear';

export type WorldEvent =
  | { readonly type: 'tailwind_rise'; readonly hero: number; readonly tier: number; readonly points: number }
  | { readonly type: 'tailwind_end'; readonly hero: number; readonly reason: TailwindEnd; readonly best: number; readonly points: number; readonly kills: number; readonly xp: number; readonly gold: number }
  | { readonly type: 'skill_start'; readonly actorId: number; readonly skill: SkillDef; readonly direction: Vec2; readonly windup: number; readonly recovery: number }
  | { readonly type: 'skill_impact'; readonly actorId: number; readonly team: Team; readonly skill: SkillDef; readonly origin: Vec2; readonly direction: Vec2; readonly hits: number; readonly echo: boolean; readonly fromPulse?: boolean }
  | { readonly type: 'revive'; readonly monsterId: number; readonly corpseId: number; readonly by: number }
  | { readonly type: 'skill_interrupt'; readonly actorId: number }
  | { readonly type: 'channel_end'; readonly actorId: number; readonly skill: SkillDef }
  | { readonly type: 'projectile_spawn'; readonly projectile: ProjectileState }
  | { readonly type: 'projectile_end'; readonly id: number; readonly pos: Vec2; readonly hit: boolean; readonly hurt?: boolean; readonly skill: SkillDef }
  | { readonly type: 'damage'; readonly targetId: number; readonly sourceId: number; readonly targetTeam: Team; readonly amount: number; readonly dealt?: number; readonly crit: boolean; readonly killed: boolean; readonly pos: Vec2; readonly direction: Vec2; readonly skill: SkillDef; readonly burn: boolean; readonly staggered?: boolean; readonly shoveGraced: boolean }
  | { readonly type: 'burn'; readonly targetId: number; readonly skill: SkillDef; readonly pos: Vec2; readonly duration: number }
  | { readonly type: 'soak'; readonly targetId: number; readonly skill: SkillDef; readonly pos: Vec2; readonly duration: number }
  | { readonly type: 'stun'; readonly monsterId: number; readonly pos: Vec2; readonly duration: number }
  | { readonly type: 'mend'; readonly actorId: number; readonly amount: number }
  | { readonly type: 'heal'; readonly sourceId: number; readonly targetId: number; readonly amount: number; readonly wanted: number; readonly skill: SkillDef; readonly pos: Vec2 }
  | { readonly type: 'guarded'; readonly monsterId: number; readonly broken: boolean; readonly pos: Vec2; readonly direction: Vec2 }
  | { readonly type: 'area'; readonly area: AreaState; readonly stage: AreaStage; readonly hits: number }
  | { readonly type: 'chain'; readonly actorId: number; readonly team: Team; readonly skill: SkillDef; readonly points: readonly Vec2[] }
  | { readonly type: 'beam'; readonly actorId: number; readonly team: Team; readonly skill: SkillDef; readonly from: Vec2; readonly to: Vec2; readonly hits: number }
  | { readonly type: 'blink'; readonly actorId: number; readonly skill: SkillDef; readonly from: Vec2; readonly to: Vec2 }
  | { readonly type: 'brand'; readonly targetId: number; readonly skill: SkillDef; readonly pos: Vec2; readonly burst: boolean }
  | { readonly type: 'hazard'; readonly hazard: HazardState; readonly burst: boolean; readonly hits: number }
  | { readonly type: 'death'; readonly actorId: number; readonly team: Team; readonly pos: Vec2; readonly direction: Vec2 }
  | { readonly type: 'monster_spawn'; readonly monsterId: number }
  | { readonly type: 'minion_rise'; readonly minionId: number; readonly pos: Vec2 }
  | { readonly type: 'minion_strike'; readonly minionId: number; readonly targetId: number; readonly skill: SkillDef; readonly windup: number; readonly pos: Vec2 }
  | { readonly type: 'minion_fade'; readonly minionId: number; readonly calledBy: string; readonly pos: Vec2 }
  | { readonly type: 'monster_remove'; readonly monsterId: number }
  | { readonly type: 'aggro'; readonly monsterId: number }
  | { readonly type: 'drop'; readonly ground: GroundItem }
  | { readonly type: 'pickup'; readonly hero: number; readonly ground: GroundItem }
  | { readonly type: 'item_found'; readonly hero: number; readonly rarity: string }
  | { readonly type: 'xp'; readonly hero: number; readonly amount: number; readonly reduced: XpReduction | null }
  | { readonly type: 'level_up'; readonly hero: number; readonly level: number }
  | { readonly type: 'skill_unlocked'; readonly hero: number; readonly skill: string; readonly slot: number | null }
  | { readonly type: 'chart_point'; readonly hero: number; readonly source: string; readonly points: number }
  | { readonly type: 'surge'; readonly surge: number }
  | { readonly type: 'surge_cleared'; readonly surge: number; readonly delay: number }
  | { readonly type: 'player_respawn'; readonly hero: number }
  | { readonly type: 'zone_changed'; readonly from: string; readonly to: string }
  | { readonly type: 'flash_seam'; readonly zone: string; readonly seconds: number }
  | { readonly type: 'checkpoint'; readonly hero: number; readonly checkpoint: string; readonly pos: Vec2 }
  | { readonly type: 'hero_step'; readonly hero: number; readonly pos: Vec2; readonly stride: Vec2 | null }
  | { readonly type: 'wake'; readonly beat: WakeBeat }
  | { readonly type: 'encounter_nearing'; readonly encounter: string }
  | { readonly type: 'encounter_shown'; readonly encounter: string; readonly pos: Vec2 }
  | { readonly type: 'explored'; readonly hero: number; readonly zone: string }
  | { readonly type: 'dialogue_line'; readonly npcId: number; readonly npc: string; readonly talk: string; readonly line: LineDef; readonly index: number; readonly last: boolean }
  | { readonly type: 'dialogue_closed'; readonly npcId: number; readonly npc: string; readonly talk: string; readonly finished: boolean; readonly replay: boolean; readonly heroes: readonly number[] }
  | { readonly type: 'quest_started'; readonly hero: number; readonly quest: string }
  | { readonly type: 'quest_advanced'; readonly hero: number; readonly quest: string; readonly objective: string }
  | { readonly type: 'quest_completed'; readonly hero: number; readonly quest: string }
  | { readonly type: 'act_ended'; readonly hero: number; readonly act: string }
  | { readonly type: 'flags_changed'; readonly hero: number; readonly flags: readonly string[] }
  | { readonly type: 'triggered'; readonly trigger: string; readonly pos: Vec2 }
  | { readonly type: 'waypoint_unlocked'; readonly hero: number; readonly zone: string }
  | { readonly type: 'exit_locked'; readonly exit: string; readonly hint: string }
  | { readonly type: 'boss_phase'; readonly monsterId: number; readonly phase: number }
  | { readonly type: 'boss_defeated'; readonly monsterId: number; readonly monster: string; readonly heroes: readonly number[]; readonly firstFor: readonly number[]; readonly yielded: boolean }
  | { readonly type: 'boss_held'; readonly monsterId: number; readonly holders: readonly number[] }
  | { readonly type: 'count_broken'; readonly monsterId: number; readonly piece: number; readonly pos: Vec2 }
  | { readonly type: 'piece_unsealed'; readonly monsterId: number }
  | { readonly type: 'bark'; readonly speaker: string; readonly line: LineDef }
  | { readonly type: 'scene_lead'; readonly scene: string; readonly npcId: number }
  | { readonly type: 'scene_ward'; readonly scene: string; readonly npcId: number; readonly wardId: number }
  | { readonly type: 'notice'; readonly reason: NoticeReason; readonly hero?: number }
  | { readonly type: 'item_identified'; readonly place: ItemPlace; readonly index: number; readonly uid: number; readonly good: boolean }
  | { readonly type: 'armed'; readonly group: string; readonly base: string; readonly where: ArmedWhere | null }
  | { readonly type: 'portal'; readonly stage: PortalStage; readonly zone: string; readonly pos: Vec2 }
  | { readonly type: 'flasks_refilled'; readonly hero: number }
  | { readonly type: 'flask_upgraded'; readonly flask: string; readonly tier: number }
  | { readonly type: 'empowered'; readonly hero: number; readonly key: string; readonly duration: number; readonly pos: Vec2 }
  | { readonly type: 'flask_used'; readonly slot: number; readonly flask: string; readonly resource: FlaskResource; readonly pos: Vec2 }
  | { readonly type: 'character_changed' }
  | { readonly type: 'powers_changed'; readonly hero: number }
  | GlitchEvent
  | { readonly type: 'path_marked'; readonly act: PathAct }
  | { readonly type: 'moment_mark'; readonly moment: MomentState }
  | { readonly type: 'moment_strike'; readonly moment: MomentState }
  | { readonly type: 'moment_woke'; readonly moment: MomentState; readonly turned: readonly number[] }
  | { readonly type: 'moment_ended'; readonly moment: MomentState; readonly outcome: MomentOutcome; readonly heroes: readonly number[] }
  | { readonly type: 'moment_gone'; readonly momentId: number }
  | { readonly type: 'moment_chest'; readonly moment: MomentState }
  | UnisonEvent
  | { readonly type: 'chest_opened'; readonly moment: MomentState; readonly pos: Vec2; readonly gold: number }
  | { readonly type: 'cache_opened'; readonly note?: string; readonly prop: number; readonly pos: Vec2; readonly gold: number }
  | { readonly type: 'run_set'; readonly zone: string; readonly depth: number; readonly price: number; readonly pins: readonly RunPin[]; readonly again: boolean }
  | { readonly type: 'descent_warden'; readonly zone: string; readonly depth: number; readonly monsterId: number; readonly name: string }
  | { readonly type: 'run_ended'; readonly zone: string; readonly depth: number; readonly end: RunEnd; readonly elapsed?: number; readonly unlockedDepth: number | null; readonly marksGained: number; readonly vowOpened?: boolean; readonly gold?: number }
  | { readonly type: 'stair_opened'; readonly zone: string; readonly depth: number; readonly row: number; readonly record: boolean }
  | { readonly type: 'hoard_lost'; readonly row: number; readonly why: HoardLoss }
  | { readonly type: 'hoard_won'; readonly row: number; readonly gold: number; readonly items: number }
  | { readonly type: 'stood_again'; readonly hero: number; readonly pos: Vec2 };
