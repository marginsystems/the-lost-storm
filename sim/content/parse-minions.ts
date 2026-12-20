import type { Fields } from './read.ts';
import { choice, colour, ContentError, fields, nullableText, positive, share, text } from './read.ts';
import type { MinionDef, MinionLook, SummonDelivery } from './minion-types.ts';
import { MINION_PILOTS } from './minion-types.ts';
import type { Content, RigDef, SkillDef } from './types.ts';

function whole(source: Fields, key: string, where: string): number {
  const value: number = positive(source, key, where);
  if (!Number.isInteger(value)) throw new ContentError(`${where}.${key}`, 'expected a whole number');
  return value;
}

function look(value: unknown, where: string): MinionLook {
  const source: Fields = fields(value, where);
  return {
    rig: source['rig'] === undefined ? null : nullableText(source, 'rig', where),
    color: colour(source, 'color', where),
    mix: share(source, 'mix', where),
    opacity: share(source, 'opacity', where),
    scale: positive(source, 'scale', where),
    strike: text(source, 'strike', where),
  };
}

export function minion(value: unknown, where: string): MinionDef {
  const source: Fields = fields(value, where);
  const reach: number = positive(source, 'reach', where);
  const sight: number = positive(source, 'sight', where);
  const leash: number = positive(source, 'leash', where);
  if (sight < reach) throw new ContentError(`${where}.sight`, 'a minion must see at least as far as it reaches');
  return {
    id: text(source, 'id', where),
    name: text(source, 'name', where),
    rise: positive(source, 'rise', where),
    fade: positive(source, 'fade', where),
    speed: positive(source, 'speed', where),
    radius: positive(source, 'radius', where),
    sight,
    leash,
    reach,
    attack: text(source, 'attack', where),
    attackEvery: positive(source, 'attackEvery', where),
    windup: positive(source, 'windup', where),
    pilot: choice(source, 'pilot', MINION_PILOTS, where),
    look: look(source['look'], `${where}.look`),
  };
}

export function summonDelivery(source: Fields, where: string): SummonDelivery {
  const count: number = whole(source, 'count', where);
  const limit: number = whole(source, 'limit', where);
  if (limit < count) throw new ContentError(`${where}.limit`, 'expected a limit of at least the count');
  const companyHome: string | null = nullableText(source, 'companyHome', where);
  const visitCompany: string | null = nullableText(source, 'visitCompany', where);
  return { type: 'summon', ...(visitCompany === null ? {} : { visitCompany }), ...(companyHome === null ? {} : { companyHome }), minion: text(source, 'minion', where), count, lifetime: positive(source, 'lifetime', where), spread: positive(source, 'spread', where), limit };
}

export function minionProblems(content: Content): string[] {
  const problems: string[] = [];
  for (const def of content.minions.values()) {
    const attack: SkillDef | undefined = content.skills.get(def.attack);
    if (attack === undefined) problems.push(`minion ${def.id} attacks with unknown skill ${def.attack}`);
    else if (attack.delivery.type === 'summon') problems.push(`minion ${def.id} attacks with ${def.attack}, which calls minions itself`);
    if (def.look.rig !== null) {
      const rig: RigDef | undefined = content.rigs.get(def.look.rig);
      if (rig === undefined) problems.push(`minion ${def.id} uses unknown rig ${def.look.rig}`);
      else if (rig.clips.actions[def.look.strike] === undefined) problems.push(`minion ${def.id} strikes with ${def.look.strike}, which rig ${def.look.rig} has no clip for`);
    }
    for (const hero of def.look.rig === null ? content.player.heroes : []) {
      if (content.rigs.get(hero.rig)?.clips.actions[def.look.strike] === undefined) problems.push(`minion ${def.id} takes the shape of hero ${hero.id}, whose rig ${hero.rig} has no clip for ${def.look.strike}`);
    }
  }
  for (const skill of content.skills.values()) {
    if (skill.delivery.type !== 'summon') continue;
    const home: string | undefined = skill.delivery.companyHome;
    const visit: string | undefined = skill.delivery.visitCompany;
    if (visit !== undefined) {
      const target = content.skills.get(visit)?.delivery;
      if (home !== undefined || target?.type !== 'summon' || target.companyHome === undefined || target.visitCompany !== undefined) problems.push(`skill ${skill.id} has invalid visiting company ${visit}`);
    }
    if (home !== undefined && !content.zones.has(home)) problems.push(`skill ${skill.id} has unknown company home ${home}`);
    if (!content.minions.has(skill.delivery.minion)) problems.push(`skill ${skill.id} calls unknown minion ${skill.delivery.minion}`);
  }
  return problems;
}
