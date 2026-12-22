import type { Content, ResistedType, SkillDef, StatBlock, ZoneDef } from '../content/types.ts';
import { RESISTED_TYPES } from '../content/types.ts';
import { buildOf, standingOf } from '../item-verdict.ts';
import type { Build, Standing, VerdictSubject } from '../item-verdict.ts';
import type { SaveData } from '../save.ts';
import { resistanceOf } from '../stats.ts';
import type { Threat } from '../threat.ts';
import { threatNear, zoneDamageMix } from '../threat.ts';
import { clampDepth, depthLevel } from '../world/run-state.ts';
import type { RunSetup, TemperRanks } from '../world/run-types.ts';
import type { Equipment } from '../world/types.ts';

export type AuditSubject = Pick<SaveData, 'level' | 'equipped' | 'allocated' | 'bar' | 'changes' | 'flags' | 'run' | 'inventory' | 'satchel' | 'stash' | 'skillPoints' | 'visited' | 'zone'>;

export const AIMS = ['balanced', 'damage', 'survival', 'resistance'] as const;
export type Aim = (typeof AIMS)[number];

interface AimWeights {
  readonly damage: number;
  readonly toughness: number;
  readonly resistance: number;
}

const WEIGHTS: Readonly<Record<Aim, AimWeights>> = {
  balanced: { damage: 1, toughness: 1, resistance: 0 },
  damage: { damage: 1, toughness: 0.2, resistance: 0 },
  survival: { damage: 0.2, toughness: 1, resistance: 0 },
  resistance: { damage: 0.25, toughness: 0.5, resistance: 3 },
};

const LEAST: number = 1e-6;

export interface AuditPlace {
  readonly name: string;
  readonly depth: number | null;
  readonly level: number;
  readonly stormTier: number;
  readonly threat: Threat;
}

export interface Trial {
  readonly equipped?: Equipment;
  readonly allocated?: readonly string[];
  readonly temper?: TemperRanks;
}

export interface Worth {
  readonly damage: number;
  readonly toughness: number;
  readonly stats: StatBlock;
  readonly lead: SkillDef | null;
  readonly resistance: Readonly<Record<ResistedType, number>>;
}

export interface Gain {
  readonly damage: number;
  readonly toughness: number;
}

export interface Bench {
  readonly content: Content;
  readonly subject: AuditSubject;
  readonly place: AuditPlace;
  readonly now: Worth;
  worth(trial: Trial): Worth;
}

function descentPlace(content: Content, subject: AuditSubject): AuditPlace | null {
  const setup: RunSetup | null = subject.run.active ?? subject.run.last;
  const zone: ZoneDef | undefined = setup === null ? undefined : content.zones.get(setup.zone);
  if (setup === null || zone === undefined || subject.level < content.runTable.minLevel) return null;
  const depth: number = clampDepth(content.runTable.depths, setup.depth);
  const level: number = depthLevel(content.runTable.depths, depth);
  return { name: zone.name, depth, level, stormTier: zone.stormTier, threat: { zones: [{ id: zone.id, name: zone.name, stormTier: zone.stormTier, level, weight: 1, ahead: false, mix: zoneDamageMix(content, zone) }] } };
}

export function auditPlace(content: Content, subject: AuditSubject): AuditPlace {
  const descent: AuditPlace | null = descentPlace(content, subject);
  if (descent !== null) return descent;
  const here: ZoneDef = content.zones.get(subject.zone) ?? content.zones.get(content.world.start) ?? [...content.zones.values()][0] ?? missingZones();
  const threat: Threat = threatNear(content, subject.visited, here, subject.level);
  const first = threat.zones[0];
  return { name: first === undefined || first.name === '' ? here.name : first.name, depth: null, level: Math.round(first?.level ?? subject.level), stormTier: first?.stormTier ?? here.stormTier, threat };
}

function missingZones(): never {
  throw new Error('the content has no zones');
}

function measured(content: Content, subject: AuditSubject, place: AuditPlace, trial: Trial): Worth {
  const equipped: Equipment = trial.equipped ?? subject.equipped;
  const player: VerdictSubject = { level: subject.level, equipped, allocated: [...(trial.allocated ?? subject.allocated)], bar: [...subject.bar], changes: subject.changes, flags: subject.flags, temper: trial.temper ?? subject.run.temper };
  const build: Build = buildOf(content, player, equipped);
  const standing: Standing = standingOf(content, build, place.threat);
  const of = (type: ResistedType): number => resistanceOf(build.stats, type, content.player.resistance, place.stormTier);
  return { damage: standing.damage, toughness: standing.toughness, stats: build.stats, lead: standing.lead, resistance: { storm: of('storm'), frost: of('frost'), fire: of('fire'), shadow: of('shadow') } };
}

export function openBench(content: Content, subject: AuditSubject): Bench {
  const place: AuditPlace = auditPlace(content, subject);
  const worth = (trial: Trial): Worth => measured(content, subject, place, trial);
  return { content, subject, place, now: worth({}), worth };
}

export function scoreOf(worth: Worth, aim: Aim): number {
  const weights: AimWeights = WEIGHTS[aim];
  const resisted: number = RESISTED_TYPES.reduce((sum: number, type: ResistedType): number => sum + worth.resistance[type], 0);
  return weights.damage * Math.log(Math.max(LEAST, worth.damage)) + weights.toughness * Math.log(Math.max(LEAST, worth.toughness)) + weights.resistance * resisted;
}

function change(to: number, from: number): number {
  if (from <= 0) return to > 0 ? 1 : 0;
  return to / from - 1;
}

export function gainOf(after: Worth, before: Worth): Gain {
  return { damage: change(after.damage, before.damage), toughness: change(after.toughness, before.toughness) };
}
