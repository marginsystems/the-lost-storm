import type { Content, MonsterDef } from '../../sim/content/types.ts';
import { wearKey, wornWearables } from '../../sim/wear.ts';
import { wornOn } from './character-library.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';

export function unloadedPieces(content: Content, library: CharacterLibrary, def: MonsterDef, rig: LoadedRig): string[] {
  return [
    ...wornOn(rig, wornWearables(content, def.rig, def.wear, null)).filter((id: string): boolean => !library.wearables.has(wearKey(rig.def.frame, id))),
    ...def.gear.filter((id: string): boolean => !library.attachments.has(id)),
  ];
}
