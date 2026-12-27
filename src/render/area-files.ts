import { clipUrl, rigClipNames } from '../../sim/content/clips.ts';
import type { Content, RigDef, SurfaceDef, WearableDef, ZoneDef } from '../../sim/content/types.ts';
import type { CharacterNeeds, WearLayer } from '../../sim/wear.ts';
import { wearFrames, wearKey, wearLayers, wearsOnFrame, zoneCharacterNeeds } from '../../sim/wear.ts';
import type { ZoneResources } from './zone-assets.ts';
import { zoneResources } from './zone-assets.ts';

export type TexturePath = (path: string) => string;

function surfaceFiles(def: SurfaceDef | undefined, texture: TexturePath): string[] {
  if (def === undefined) return [];
  return [def.color, def.normal, def.orm].filter((path: string | null): path is string => path !== null).map(texture);
}

function rigFiles(def: RigDef | undefined): string[] {
  if (def === undefined) return [];
  const clips: string[] = def.clipFolder === '' ? [] : rigClipNames(def).map((clip: string): string => clipUrl(def, clip));
  return def.private === undefined ? [def.url, ...clips] : clips;
}

function wearFiles(content: Content, wanted: ReadonlySet<string>): string[] {
  return wearFrames(content).flatMap((frame: string): string[] =>
    [...content.wearables.values()].filter((def: WearableDef): boolean => wanted.has(wearKey(frame, def.id)) && wearsOnFrame(def, frame))
      .flatMap((def: WearableDef): string[] => wearLayers(def, frame).map((layer: WearLayer): string => layer.model)),
  );
}

export function areaFiles(content: Content, zone: ZoneDef, texture: TexturePath, requested?: CharacterNeeds): Set<string> {
  const { models, surfaces }: ZoneResources = zoneResources(content, [zone], requested);
  const needs: CharacterNeeds = requested ?? zoneCharacterNeeds(content, zone, null);
  const held: string[] = [...needs.attachments].flatMap((id: string): string[] => {
    const model: string | undefined = content.attachments.get(id)?.model;
    return model === undefined ? [] : [model];
  });
  return new Set<string>([
    ...models,
    ...[...surfaces].flatMap((id: string): string[] => surfaceFiles(content.surfaces.get(id), texture)),
    ...[...needs.rigs].flatMap((id: string): string[] => rigFiles(content.rigs.get(id))),
    ...wearFiles(content, new Set<string>(needs.wearables)),
    ...held,
  ]);
}
