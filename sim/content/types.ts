import type { AtlasDef } from './atlas-types.ts';
import type { ChartDef } from './chart-types.ts';
import type { FactionDef, MonsterModDef, RecoveryDef } from './combat-types.ts';
import type { Condition } from './condition-types.ts';
import type { FlaskDef } from './flasks.ts';
import type { AffixDef, DropLean, FamilyDef, ItemBaseDef, ItemScaling, RarityDef } from './item-types.ts';
import type { MarkerLibrary } from './marker-types.ts';
import type { MinionDef } from './minion-types.ts';
import type { MomentLibrary } from './moment-types.ts';
import type { MonsterDef, MonsterScaling } from './monster-types.ts';
import type { PlayerDef } from './player-types.ts';
import type { PropDef, SurfaceDef } from './prop-types.ts';
import type { LineDef, NpcDef, QuestDef } from './quest-types.ts';
import type { PackRanks } from './rank-types.ts';
import type { AttachmentDef, RigDef } from './rig-types.ts';
import type { ActEnd, RetiredZones } from './road-types.ts';
import type { RunTableDef } from './run-table-types.ts';
import type { WardDef } from './scene-types.ts';
import type { SkillDef } from './skill-types.ts';
import type { BookDef, StoryFlags } from './story-types.ts';
import type { TailwindDef } from './tailwind-types.ts';
import type { TradeDef } from './trade-types.ts';
import type { SkillTreeNodeDef } from './tree-types.ts';
import type { WearableDef } from './wear-types.ts';
import type { ZoneDef } from './zone-types.ts';
export type { WeaponKind } from './item-types.ts';
export type { ZoneAmbience } from './ambience-types.ts';
export type { AtlasChain, AtlasDef, AtlasFeature, AtlasFeatureKind, AtlasLabel, AtlasPoint, AtlasRoad, MapPlace } from './atlas-types.ts';
export { ATLAS_FEATURE_KINDS } from './atlas-types.ts';
export type { BossAffinity, BossAnchor, BossBarks, BossDef, BossDrop, BossFirstKill, BossPhase, BossPoise, BossPresence, BossSkill, CountBreak, PieceStrikes } from './boss-types.ts';
export type { XpAfter, XpCurve, XpGap, XpReduction } from './xp-types.ts';
export { VFX_CUES, VFX_MAX_FORKS, VFX_STYLES } from './vfx-types.ts';
export type { SkillVfx, VfxCue, VfxImpact, VfxLightning, VfxStyle } from './vfx-types.ts';
export type { ExitLook, NpcRoutine, NpcStop, PackMember, PackReturn, PackWait, SurgeRules, ZoneCheckpoint, DuelGear, ZoneDef, ZoneDuel, ZoneEdge, ZoneExit, ZoneKind, ZoneNpc, ZoneOutside, ZonePack, ZonePoint, ZoneProp, ZoneReturn, ZoneSize, ZoneVoice, ZoneWalls, ZoneWaypoint } from './zone-types.ts';
export { DUEL_GEAR, ZONE_KINDS } from './zone-types.ts';
export type { ZoneFall } from './fall-types.ts';
export type { DefeatObjective, EitherObjective, LineDef, ObjectiveGift, MomentObjective, NpcDef, ObjectiveBase, ObjectiveDef, PathObjective, QuestDef, QuestRoad, ReachObjective, TalkDef, TalkObjective } from './quest-types.ts';
export { ARMOUR_MATERIALS, CAST_ORIGINS, GROUND_KEEPS, GROUND_MODELS, ITEM_STATS, POWER_TARGETS, POWER_TRIGGERS, RARITY_MARKERS, WEAPON_KINDS } from './item-types.ts';
export type { AffixDef, ArmourMaterial, DropLean, BuffEffect, CastEffect, EmpowerEffect, EmpowerLook, FlaskEffect, RestoreEffect, CastOrigin, FamilyDef, GroundKeep, GroundLook, GroundModel, ItemBaseDef, ItemScaling, ItemStat, PowerDef, PowerEffect, PowerTarget, PowerTrigger, PowerTriggerDef, RarityDef, RarityMarker, ItemUse, PortalUse } from './item-types.ts';
export type { ChartCommon, ChartDef, CommonPlace, SpecialtyDef, ChartGroup, ChartPath, ChartRespec, PointGrant, SkillTarget, SkillVariant, WeaponGroup } from './chart-types.ts';
export type { FlameLight, GlowLight, GlowLit, PropCache, PropClimb, PropDef, PropLid, PropLight, PropSeat, SurfaceDef, SurfaceGlow, SurfaceHeat } from './prop-types.ts';
export type { AttachmentDef, PictureView, RigActionClip, RigChain, RigClips, RigCollider, RigPrivateBody, RigPrivateClip, RigPrivateClips, RigStrikeClip, RigContact, RigDef, RigDynamics, RigGait, RigSocket, RigStanceClips, Triple } from './rig-types.ts';
export { PICTURE_VIEWS } from './rig-types.ts';
export type { AroundScatter, CliffScatter, OpenScatter, ScatterSize, ZoneScatter } from './scatter-types.ts';
export { SCATTER_TYPES } from './scatter-types.ts';
export { OBJECTIVE_STATES, QUEST_STATES } from './condition-types.ts';
export type { Condition, FlagCondition, ObjectiveCondition, ObjectiveState, QuestCondition, QuestState, RestraintCondition } from './condition-types.ts';
export { DAMAGE_TYPES, MOD_OPS, RESISTED_TYPES, STAT_IDS } from './stat-types.ts';
export type { ArmourScale, DamageType, ModOp, ResistanceRules, ResistedType, StatBlock, StatCap, StatId, StatMod } from './stat-types.ts';
export { SKILL_CATEGORIES, SKILL_ELEMENTS, SKILL_MOD_FIELDS } from './skill-types.ts';
export type { ArcDelivery, ComboStep, DashDelivery, Delivery, EmpoweredMod, LevelCooldown, NovaDelivery, ProjectileDelivery, SkillBinding, SkillCap, SkillCategory, SkillCombo, SkillDamage, SkillDef, SkillElement, SkillEmpowerment, SkillMod, SkillModField } from './skill-types.ts';
export { BODY_MATERIALS } from './monster-types.ts';
export type { BodyMaterial, ChaserBehaviour, FixedBehaviour, MonsterBehaviour, MonsterDef, MonsterLoot, MonsterScaling, RangedBehaviour, ScalingPoint, ScalingRamp, XpBeyond } from './monster-types.ts';
export { ITEM_SLOTS, WEAR_REGIONS } from './wear-types.ts';
export type { ItemSlot, WearableDef, WearAccent, WearMark, WearRegion } from './wear-types.ts';
export { STANCES, TREE_NODE_KINDS } from './tree-types.ts';
export type { PlaceMastery, SkillTreeNodeDef, Stance, StanceMod, TreeNodeKind } from './tree-types.ts';
export { MANA_SHOWS, NAME_STYLES } from './player-types.ts';
export type { DeathPenalty, FirstDropDef, HeroDef, ManaShows, NameStyle, PlayerBoonDef, PlayerDef } from './player-types.ts';

export interface ActDef {
  readonly id: string;
  readonly title: string;
  readonly name: string;
  readonly atlas: AtlasDef;
  readonly end: ActEnd | null;
}

export interface RestraintMark {
  readonly when: readonly Condition[];
}

export interface PartyRules {
  readonly range: number;
  readonly xpPerMember: number;
  readonly lifePerMember: number;
}

export interface WorldDef {
  readonly start: string;
  readonly town: string;
  readonly opening: string | null;
  readonly legacyFlags: StoryFlags;
  readonly scaling: MonsterScaling;
  readonly party: PartyRules;
  readonly recovery: RecoveryDef;
  readonly storyWard: WardDef;
  readonly acts: readonly ActDef[];
  readonly retired: RetiredZones | null;
  readonly withheld: readonly string[];
  readonly restraint: readonly RestraintMark[];
}

export interface Content {
  readonly skills: ReadonlyMap<string, SkillDef>;
  readonly monsters: ReadonlyMap<string, MonsterDef>;
  readonly monsterMods: ReadonlyMap<string, MonsterModDef>;
  readonly factions: ReadonlyMap<string, FactionDef>;
  readonly rarities: readonly RarityDef[];
  readonly itemBases: ReadonlyMap<string, ItemBaseDef>;
  readonly families: ReadonlyMap<string, FamilyDef>;
  readonly leaning: boolean;
  readonly leans: readonly DropLean[];
  readonly affixes: ReadonlyMap<string, AffixDef>;
  readonly itemScaling: ItemScaling;
  readonly skillTree: readonly SkillTreeNodeDef[];
  readonly chart: ChartDef;
  readonly rigs: ReadonlyMap<string, RigDef>;
  readonly attachments: ReadonlyMap<string, AttachmentDef>;
  readonly wearables: ReadonlyMap<string, WearableDef>;
  readonly baseLayers: ReadonlyMap<string, readonly string[]>;
  readonly surfaces: ReadonlyMap<string, SurfaceDef>;
  readonly props: ReadonlyMap<string, PropDef>;
  readonly zones: ReadonlyMap<string, ZoneDef>;
  readonly world: WorldDef;
  readonly npcs: ReadonlyMap<string, NpcDef>;
  readonly lines: ReadonlyMap<string, LineDef>;
  readonly quests: ReadonlyMap<string, QuestDef>;
  readonly books: ReadonlyMap<string, BookDef>;
  readonly player: PlayerDef;
  readonly flasks: readonly FlaskDef[];
  readonly trade: TradeDef;
  readonly moments: MomentLibrary;
  readonly packRanks: PackRanks;
  readonly runTable: RunTableDef;
  readonly tailwind: TailwindDef;
  readonly markers: MarkerLibrary;
  readonly minions: ReadonlyMap<string, MinionDef>;
}
