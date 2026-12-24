import type { MonsterDef, PackMember, SkillDef, ZoneDef, ZonePack } from '../content/types.ts';
import type { Rng } from '../rng.ts';
import { createRng, pickWeighted } from '../rng.ts';

export interface PackKind {
  readonly id: string;
  readonly together: number;
  readonly weight: number;
  readonly heft: number;
}

export const DESCENT_PACK = { salt: 0x5bd1e995, heft: 80, crest: 0.65, shooter: 1.6, puller: 2.2, least: 2, most: 8 } as const;

function countIn(pack: ZonePack, id: string): number {
  return pack.members.reduce((sum: number, member: PackMember): number => sum + (member.monster === id ? member.count : 0), 0);
}

function harmOf(skill: SkillDef | undefined): number {
  if (skill?.delivery.type === 'projectile') return DESCENT_PACK.shooter;
  return skill?.delivery.type === 'area' && skill.delivery.pull > 0 ? DESCENT_PACK.puller : 1;
}

export function heftOf(monster: Pick<MonsterDef, 'life'>, skill: SkillDef | undefined): number {
  return monster.life * harmOf(skill);
}

export function groundKinds(host: Pick<ZoneDef, 'packs'>, enemies: readonly MonsterDef[], skills: ReadonlyMap<string, SkillDef>): PackKind[] {
  return enemies.map((enemy: MonsterDef): PackKind => {
    const counts: readonly number[] = host.packs.map((pack: ZonePack): number => countIn(pack, enemy.id));
    return { id: enemy.id, together: Math.max(1, ...counts), weight: counts.reduce((sum: number, count: number): number => sum + count, 0), heft: heftOf(enemy, skills.get(enemy.skill)) };
  });
}

export function mixedMembers(rng: Rng, kinds: readonly PackKind[], lead: string, count: number): PackMember[] {
  const members: PackMember[] = [];
  let next: PackKind | null = kinds.find((kind: PackKind): boolean => kind.id === lead) ?? null;
  let left: number = count * DESCENT_PACK.heft - (next?.heft ?? 0) * DESCENT_PACK.crest;
  let stood: number = 0;
  while (next !== null && stood < DESCENT_PACK.most) {
    const wanted: number = Math.max(1, Math.round(left / next.heft));
    const taken: number = Math.min(wanted, next.together, DESCENT_PACK.most - stood);
    members.push({ monster: next.id, count: taken, mods: [] });
    stood += taken;
    left -= taken * next.heft;
    const others: PackKind[] = kinds.filter((kind: PackKind): boolean => !members.some((member: PackMember): boolean => member.monster === kind.id));
    const fitting: PackKind[] = others.filter((kind: PackKind): boolean => kind.heft <= left * 2);
    const lightest: PackKind | undefined = others.toSorted((one: PackKind, other: PackKind): number => one.heft - other.heft)[0];
    next = pickWeighted(rng, fitting) ?? (stood < DESCENT_PACK.least ? (lightest ?? null) : null);
  }
  return members;
}

export function mixPacks(host: Pick<ZoneDef, 'packs'>, enemies: readonly MonsterDef[], packs: readonly ZonePack[], skills: ReadonlyMap<string, SkillDef>, seed: number): ZonePack[] {
  const kinds: readonly PackKind[] = groundKinds(host, enemies, skills);
  const rng: Rng = createRng(Math.imul(seed, DESCENT_PACK.salt));
  return packs.map((pack: ZonePack): ZonePack => ({ ...pack, members: pack.members.flatMap((member: PackMember): PackMember[] => mixedMembers(rng, kinds, member.monster, member.count)) }));
}
