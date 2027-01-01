import type { MeshStandardMaterial } from 'three';
import type { HeroAppearance } from '../../sim/appearance.ts';
import type { InnerLight } from '../../sim/content/rig-types.ts';
import type { MonsterDef } from '../../sim/content/types.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import type { ArmourTrim } from './armour-finish.ts';
import { isBareSkin } from './bare-skin.ts';
import { crestFor } from './boss-crests.ts';
import { CORNER_SOURCE } from './corner-material.ts';
import { noteCorners } from './corner-paint.ts';
import type { BodySkin } from './enemy-finish.ts';
import { GHOST } from './ghost-material.ts';

export interface JoinedLook extends BodySkin {
  readonly enemy?: MonsterDef;
  readonly bystander?: boolean;
  readonly appearance?: HeroAppearance;
  readonly secondaryMotion?: boolean;
  readonly inner?: InnerLight | undefined;
}

export function joinsBody(look: JoinedLook, rig: string): boolean {
  if (rig === MAGE_RIG || look.appearance !== undefined || look.secondaryMotion === true) return false;
  if (look.coat !== undefined || look.gloss !== undefined || look.inner !== undefined) return false;
  if (look.enemy === undefined) return look.bystander === true;
  return look.enemy.boss === null && look.enemy.crust === null && look.enemy.mantle !== 'dial' && crestFor(look.enemy) === undefined;
}

function glows({ emissive, emissiveIntensity }: MeshStandardMaterial): boolean {
  return emissiveIntensity > 0 && emissive.r + emissive.g + emissive.b > 0;
}

function joinsCorners(source: MeshStandardMaterial, made: MeshStandardMaterial, trim: ArmourTrim | null): boolean {
  return source !== CORNER_SOURCE && !source.transparent && source.alphaTest === 0 && source.alphaMap === null && source.emissiveMap === null && !glows(made) && trim?.royal !== true;
}

export function markCorners(source: MeshStandardMaterial, made: MeshStandardMaterial, wakeLamps: number, trim: ArmourTrim | null, worn: boolean): void {
  if (wakeLamps === 1 && joinsCorners(source, made, trim)) noteCorners(made, { trim, skin: isBareSkin(source.name), eye: source.name === GHOST.eyes, worn });
}
