import type { Document, Material, Texture } from '@gltf-transform/core';
import { copyToDocument } from '@gltf-transform/functions';
import { required } from './mage-worn-parts.ts';

export interface Fabric {
  readonly roughness: number;
  readonly metallic: number;
  readonly woven: number;
  readonly weave?: string;
}

export const WEAVE: string = 'cloth';

function named(document: Document, name: string): Material {
  return required(document.getRoot().listMaterials().find((candidate: Material): boolean => candidate.getName() === name), name);
}

export function fabricsOf(document: Document, source: Document, fabrics: Readonly<Record<string, Fabric>>): Map<string, Material> {
  const weaves: readonly string[] = [...new Set<string>(Object.values(fabrics).filter((fabric: Fabric): boolean => fabric.woven > 0).map(({ weave = WEAVE }: Fabric): string => weave))];
  const patterns: readonly Texture[] = weaves.map((weave: string): Texture => required(named(source, weave).getNormalTexture(), `${weave} weave`));
  const copies = copyToDocument(document, source, [...patterns]);
  const patternOf = (weave: string): Texture => {
    const copy = copies.get(required(patterns[weaves.indexOf(weave)], weave));
    return required(document.getRoot().listTextures().find((candidate: Texture): boolean => candidate === copy), weave);
  };
  return new Map<string, Material>(Object.entries(fabrics).map(([name, { roughness, metallic, woven, weave = WEAVE }]: [string, Fabric]): [string, Material] => {
    const material: Material = document.createMaterial(name).setRoughnessFactor(roughness).setMetallicFactor(metallic).setDoubleSided(true);
    if (woven > 0) material.setNormalTexture(patternOf(weave)).setNormalScale(woven);
    return [name, material];
  }));
}

export function skinOf(document: Document, source: Document, name: string): Material {
  const bare: Material = named(source, name);
  return document.createMaterial(name).setBaseColorFactor(bare.getBaseColorFactor()).setRoughnessFactor(bare.getRoughnessFactor()).setMetallicFactor(bare.getMetallicFactor());
}
