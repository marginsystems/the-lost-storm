import type { CompanionKind } from '../content/run-table-types.ts';
import type { MonsterDef, PackMember, SkillDef, ZoneDef, ZonePack } from '../content/types.ts';
import type { Rng } from '../rng.ts';
import { createRng, pickWeighted } from '../rng.ts';

export interface PackKind {
  readonly id: string;
  readonly together: number;
  readonly weight: number;
  readonly heft: number;
}

export const DESCENT_PACK = { salt: 0x5bd1e995, heft: 80, crest: 0.65, shooter: 1.6, puller: 2.2, faced: 0.6, light: 80, escort: 2, least: 2, most: 8 } as const;

function countIn(pack: ZonePack, id: string): number {
  return pack.members.reduce((sum: number, member: PackMember): number => sum + (member.monster === id ? member.count : 0), 0);
}

function harmOf(skill: SkillDef | undefined): number {
  if (skill?.delivery.type === 'projectile') return DESCENT_PACK.shooter;
  return skill?.delivery.type === 'area' && skill.delivery.pull > 0 ? DESCENT_PACK.puller : 1;
}

export function shieldOf(guard: MonsterDef['guard']): number {
  return guard === null ? 1 : 1 / (1 - DESCENT_PACK.faced * (1 - guard.damageTaken));
}

export function heftOf(monster: Pick<MonsterDef, 'life'> & Partial<Pick<MonsterDef, 'guard'>>, skill: SkillDef | undefined): number {
  return monster.life * harmOf(skill) * shieldOf(monster.guard ?? null);
}

export function groundKinds(host: Pick<ZoneDef, 'packs'>, enemies: readonly MonsterDef[], skills: ReadonlyMap<string, SkillDef>, companions: readonly CompanionKind[] = []): PackKind[] {
  return enemies.map((enemy: MonsterDef): PackKind => {
    const companion: CompanionKind | undefined = companions.find((kind: CompanionKind): boolean => kind.monster === enemy.id);
    if (companion !== undefined) return { id: enemy.id, together: companion.together, weight: companion.weight, heft: heftOf(enemy, skills.get(enemy.skill)) };
    const counts: readonly number[] = host.packs.map((pack: ZonePack): number => countIn(pack, enemy.id));
    return { id: enemy.id, together: Math.max(1, ...counts), weight: counts.reduce((sum: number, count: number): number => sum + count, 0), heft: heftOf(enemy, skills.get(enemy.skill)) };
  });
}

function lightestOf(kinds: readonly PackKind[]): PackKind | null {
  return kinds.toSorted((one: PackKind, other: PackKind): number => one.heft - other.heft)[0] ?? null;
}

export function mixedMembers(rng: Rng, kinds: readonly PackKind[], lead: string, count: number): PackMember[] {
  const members: PackMember[] = [];
  let next: PackKind | null = kinds.find((kind: PackKind): boolean => kind.id === lead) ?? null;
  let left: number = count * DESCENT_PACK.heft;
  let toughest: number = 0;
  let stood: number = 0;
  let alone: boolean = false;
  const crestOf = (kind: PackKind): number => Math.max(0, kind.heft - toughest) * DESCENT_PACK.crest;
  while (next !== null && stood < DESCENT_PACK.most) {
    left -= crestOf(next);
    toughest = Math.max(toughest, next.heft);
    const wanted: number = Math.max(alone && next.heft <= DESCENT_PACK.light ? DESCENT_PACK.escort : 1, Math.round(left / next.heft));
    const taken: number = Math.min(wanted, next.together, DESCENT_PACK.most - stood);
    members.push({ monster: next.id, count: taken, mods: [] });
    stood += taken;
    left -= taken * next.heft;
    const others: PackKind[] = kinds.filter((kind: PackKind): boolean => !members.some((member: PackMember): boolean => member.monster === kind.id));
    const fitting: PackKind[] = others.filter((kind: PackKind): boolean => kind.heft + crestOf(kind) <= left * 2);
    next = pickWeighted(rng, fitting);
    alone = next === null && stood < DESCENT_PACK.least;
    if (alone) next = pickWeighted(rng, others.filter((kind: PackKind): boolean => kind.heft <= DESCENT_PACK.light)) ?? lightestOf(others);
  }
  return members;
}

export function leadOf(rng: Rng, kinds: readonly PackKind[], lead: string, count: number): string {
  const holds = (kind: PackKind): boolean => kind.heft <= count * DESCENT_PACK.heft;
  if (kinds.every((kind: PackKind): boolean => kind.id !== lead || holds(kind))) return lead;
  return pickWeighted(rng, kinds.filter(holds))?.id ?? lead;
}

export function mixPacks(host: Pick<ZoneDef, 'packs'>, enemies: readonly MonsterDef[], packs: readonly ZonePack[], skills: ReadonlyMap<string, SkillDef>, seed: number, companions: readonly CompanionKind[] = []): ZonePack[] {
  const kinds: readonly PackKind[] = groundKinds(host, enemies, skills, companions);
  const rng: Rng = createRng(Math.imul(seed, DESCENT_PACK.salt));
  return packs.map((pack: ZonePack): ZonePack => ({ ...pack, members: pack.members.flatMap((member: PackMember): PackMember[] => mixedMembers(rng, kinds, leadOf(rng, kinds, member.monster, member.count), member.count)) }));
}
