import type { GlowLit, SurfaceDef, SurfaceGem, SurfaceGlow, SurfaceHeat } from './prop-types.ts';
import type { Fields } from './read.ts';
import { choice, colour, fields, flag, nonNegative, nullableText, numeric, positive, share, text } from './read.ts';

const GLOW_LIT: readonly GlowLit[] = ['tint', 'vein', 'pool'];

function surfaceGlow(value: unknown, where: string): SurfaceGlow | null {
  if (value === null || value === undefined) return null;
  const source: Fields = fields(value, where);
  return {
    color: colour(source, 'color', where),
    strength: positive(source, 'strength', where),
    cover: share(source, 'cover', where),
    cracks: share(source, 'cracks', where),
    scale: positive(source, 'scale', where),
    flow: nonNegative(source, 'flow', where),
    pulse: nonNegative(source, 'pulse', where),
    lit: source['lit'] === undefined ? 'tint' : choice(source, 'lit', GLOW_LIT, where),
  };
}

function surfaceGem(value: unknown, where: string): Pick<SurfaceDef, 'gem'> {
  if (value === null || value === undefined) return {};
  const source: Fields = fields(value, where);
  const gem: SurfaceGem = { color: colour(source, 'color', where), strength: positive(source, 'strength', where), roughness: share(source, 'roughness', where) };
  return { gem };
}

function surfaceHeat(value: unknown, where: string): SurfaceHeat | null {
  if (value === null || value === undefined) return null;
  const source: Fields = fields(value, where);
  return {
    skill: text(source, 'skill', where),
    lifeShare: positive(source, 'lifeShare', where),
    hurtsMonsters: source['hurtsMonsters'] === undefined ? true : flag(source, 'hurtsMonsters', where),
  };
}

export function surface(value: unknown, where: string): SurfaceDef {
  const source: Fields = fields(value, where);
  return {
    id: text(source, 'id', where),
    color: text(source, 'color', where),
    normal: nullableText(source, 'normal', where),
    orm: nullableText(source, 'orm', where),
    metres: positive(source, 'metres', where),
    tint: text(source, 'tint', where),
    roughness: numeric(source, 'roughness', where),
    metalness: numeric(source, 'metalness', where),
    normalScale: numeric(source, 'normalScale', where),
    spill: numeric(source, 'spill', where),
    pace: source['pace'] === undefined ? 1 : positive(source, 'pace', where),
    glow: surfaceGlow(source['glow'], `${where}.glow`),
    heat: surfaceHeat(source['heat'], `${where}.heat`),
    ...surfaceGem(source['gem'], `${where}.gem`),
    weathered: source['weathered'] === undefined ? false : flag(source, 'weathered', where),
    still: source['still'] === undefined ? false : flag(source, 'still', where),
    blocks: source['blocks'] === undefined ? false : flag(source, 'blocks', where),
  };
}
