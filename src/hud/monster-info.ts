import { hasStaggerBar } from '../../sim/world/stun.ts';
import type { MonsterModDef } from '../../sim/content/combat-types.ts';
import type { Content, MonsterDef, SkillDef } from '../../sim/content/types.ts';
import { momentOfEcho } from '../../sim/world/moments.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { categoryName } from './chart-ability.ts';
import { key, t, tn } from '../../sim/text/translate.ts';

export type MonsterLine =
  | { readonly kind: 'ability'; readonly name: string; readonly tags: string; readonly effect: string }
  | { readonly kind: 'resist'; readonly text: string }
  | { readonly kind: 'weak'; readonly text: string }
  | { readonly kind: 'state'; readonly text: string };

function ability(skill: SkillDef, name: string): MonsterLine {
  return { kind: 'ability', name, tags: categoryName(skill.category), effect: skill.description };
}

function abilities(content: Content, def: MonsterDef): MonsterLine[] {
  const ids: string[] = [def.skill, ...(def.boss?.phases.flatMap((phase): string[] => phase.skills.map((entry): string => entry.skill)) ?? [])];
  if (def.support !== null) ids.push(def.support);
  const lines: MonsterLine[] = [];
  for (const id of new Set<string>(ids)) {
    const skill: SkillDef | undefined = content.skills.get(id);
    if (skill !== undefined) lines.push(ability(skill, skill.name));
  }
  const last: SkillDef | undefined = def.deathSkill === null ? undefined : content.skills.get(def.deathSkill);
  if (last !== undefined) lines.push(ability(last, t('On death: {skill}', { skill: last.name })));
  if (def.summon !== null) {
    const kin: MonsterDef = def.summon.monster === null ? def : (content.monsters.get(def.summon.monster) ?? def);
    lines.push({ kind: 'ability', name: tn('Calls {count} {monster} every {seconds}s', 'Calls {count} {monster} every {seconds}s', def.summon.count, { monster: kin.name, seconds: Number(def.summon.cooldown.toFixed(1)) }), tags: '', effect: '' });
  }
  return lines;
}

type Poise = 'knockback' | 'stagger';

interface PoiseWords {
  readonly immune: string;
  readonly resists: string;
  readonly easily: string;
}

const POISE_WORDS: Readonly<Record<Poise, PoiseWords>> = {
  knockback: { immune: key('Immune to knockback'), resists: key('Resists knockback'), easily: key('Easily knocked back') },
  stagger: { immune: key('Immune to stagger'), resists: key('Resists stagger'), easily: key('Easily staggered') },
};

function poiseLine(what: Poise, share: number): MonsterLine | null {
  const words: PoiseWords = POISE_WORDS[what];
  if (share <= 0) return { kind: 'resist', text: t(words.immune) };
  if (share < 1) return { kind: 'resist', text: t(words.resists) };
  if (share > 1) return { kind: 'weak', text: t(words.easily) };
  return null;
}

function defences(def: MonsterDef, metered: boolean): MonsterLine[] {
  const lines: MonsterLine[] = [];
  const knock: MonsterLine | null = poiseLine('knockback', def.boss === null ? def.poise.knockback : def.boss.poise.knockback);
  const stagger: MonsterLine | null = metered ? { kind: 'resist', text: t('Fill the stagger bar to interrupt') } : poiseLine('stagger', def.poise.stagger);
  if (knock !== null) lines.push(knock);
  if (stagger !== null) lines.push(stagger);
  if (def.guard !== null) {
    lines.push({ kind: 'resist', text: t('Guards its front') });
    lines.push({ kind: 'weak', text: t('Open from behind, and a heavy blow breaks its guard') });
  }
  return lines;
}

function stateTexts(world: World, monster: MonsterState): string[] {
  const def: MonsterDef = monster.def;
  const texts: string[] = [];
  if (def.boss !== null) texts.push(t('Boss'));
  if (def.rank !== null) texts.push(def.rank.leader ? t('{rank} leader', { rank: def.rank.name }) : def.rank.name);
  else if (def.mods.length > 0) texts.push(t('Elite'));
  if (def.faction === world.content.moments.faction) texts.push(t('Hostile echo'));
  if (momentOfEcho(world, monster.id) !== null) texts.push(t('Bound to a moment'));
  if (monster.revived) texts.push(t('Raised again'));
  if (monster.summonerId !== null) texts.push(t('Called by another'));
  if (def.dormant !== null && !monster.aggro) texts.push(t('Asleep until it hears you'));
  switch (def.behaviour.type) {
    case 'ranged':
      texts.push(t('Keeps its distance'));
      break;
    case 'stalker':
      texts.push(t('Circles before it strikes'));
      break;
    case 'swarm':
      texts.push(t('Surrounds you with its kind'));
      break;
    case 'ambush':
      texts.push(t('Waits for you to come close, then springs'));
      break;
    case 'fixed':
      texts.push(monster.sealed ? t('Sealed') : t('Stands fixed'));
      break;
    case 'chaser':
      break;
  }
  return texts;
}

function modLines(content: Content, def: MonsterDef): MonsterLine[] {
  return def.mods.flatMap((id: string): MonsterLine[] => {
    const mod: MonsterModDef | undefined = content.monsterMods.get(id);
    return mod === undefined || mod.line.length === 0 ? [] : [{ kind: 'state', text: mod.line }];
  });
}

function stateLines(texts: readonly string[]): MonsterLine[] {
  return texts.map((text: string): MonsterLine => ({ kind: 'state', text }));
}

export interface RankPlate {
  readonly color: string | null;
  readonly mods: string;
}

export function rankPlate(content: Content, def: MonsterDef): RankPlate {
  if (def.rank === null) return { color: null, mods: '' };
  const prefixes: string[] = def.mods.flatMap((id: string): string[] => {
    const mod: MonsterModDef | undefined = content.monsterMods.get(id);
    return mod === undefined ? [] : [mod.prefix];
  });
  return { color: def.rank.color, mods: prefixes.join(' · ') };
}

export function monsterLines(world: World, monster: MonsterState): MonsterLine[] {
  return [...stateLines(stateTexts(world, monster)), ...modLines(world.content, monster.def), ...abilities(world.content, monster.def), ...defences(monster.def, hasStaggerBar(world, monster))];
}

export interface MonsterInfo {
  readonly content: Content;
  readonly def: MonsterDef;
  readonly states: readonly string[];
  readonly lines: readonly MonsterLine[];
  readonly key: string;
  readonly parts: readonly string[];
  readonly said: string;
}

function sameTexts(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((text: string, index: number): boolean => text === b[index]);
}

export function monsterInfo(before: MonsterInfo | null, world: World, monster: MonsterState): MonsterInfo {
  const states: string[] = stateTexts(world, monster);
  if (before !== null && before.content === world.content && before.def === monster.def && sameTexts(before.states, states)) return before;
  const lines: MonsterLine[] = [...stateLines(states), ...modLines(world.content, monster.def), ...abilities(world.content, monster.def), ...defences(monster.def, hasStaggerBar(world, monster))];
  const parts: string[] = monsterSummaryParts(lines);
  return { content: world.content, def: monster.def, states, lines, key: JSON.stringify(lines), parts, said: parts.join(' · ') };
}

export function monsterSummary(lines: readonly MonsterLine[]): string {
  return monsterSummaryParts(lines).join(' · ');
}

export function monsterSummaryParts(lines: readonly MonsterLine[]): string[] {
  return lines
    .map((line: MonsterLine): string => {
      switch (line.kind) {
        case 'ability':
          return line.tags.length > 0 ? line.tags : line.name;
        case 'resist':
        case 'weak':
        case 'state':
          return line.text;
      }
      return '';
    })
    .filter((text: string, index: number, all: readonly string[]): boolean => text.length > 0 && all.indexOf(text) === index);
}

export function reusedPhrases(shown: readonly string[], wanted: readonly string[]): (number | null)[] {
  let from: number = 0;
  return wanted.map((phrase: string): number | null => {
    const at: number = shown.indexOf(phrase, from);
    if (at < 0) return null;
    from = at + 1;
    return at;
  });
}
