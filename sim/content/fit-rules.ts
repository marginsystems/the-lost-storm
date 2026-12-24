import type { Content, RigDef, WearableDef } from './types.ts';

export function fitProblems(content: Content): string[] {
  const problems: string[] = [];
  const need = (ok: boolean, message: string): void => {
    if (!ok) problems.push(message);
  };
  const frames: ReadonlySet<string> = new Set([...content.rigs.values()].map((rigDef: RigDef): string => rigDef.frame).filter((frame: string): boolean => frame !== ''));
  for (const rigDef of content.rigs.values()) {
    if (rigDef.pictureFrame !== undefined) need(frames.has(rigDef.pictureFrame), `rig ${rigDef.id} pictures gear on unknown frame ${rigDef.pictureFrame}`);
  }
  for (const def of content.wearables.values()) {
    for (const frame of def.frames ?? []) need(frames.has(frame), `wearable ${def.id} fits unknown frame ${frame}`);
    need(def.showsFringe !== true || def.covers.includes('hair'), `wearable ${def.id} shows the fringe of hair it does not cover`);
    for (const [material, surfaceId] of Object.entries(def.surfaces)) need(content.surfaces.has(surfaceId), `wearable ${def.id} dresses ${material} in unknown surface ${surfaceId}`);
    for (const [frame, tints] of def.pieceTintsByFrame ?? []) {
      need(frames.has(frame), `wearable ${def.id} tints unknown frame ${frame}`);
      if (def.pieces.length === 0) continue;
      for (const piece of Object.keys(tints)) need(def.pieces.includes(piece), `wearable ${def.id} tints unselected piece ${piece} on frame ${frame}`);
    }
  }
  const named: ReadonlySet<string> = new Set<string>([...content.wearables.values()].flatMap((def: WearableDef): string[] => (def.fit === null ? [] : [def.fit])));
  for (const def of content.wearables.values()) {
    for (const [fit, id] of Object.entries(def.fits)) {
      const other: WearableDef | undefined = content.wearables.get(id);
      if (!named.has(fit)) problems.push(`wearable ${def.id} fits over ${fit}, which no wearable is`);
      if (other === undefined) {
        problems.push(`wearable ${def.id} fits over ${fit} as unknown wearable ${id}`);
        continue;
      }
      if (other.region !== def.region) problems.push(`wearable ${def.id} fits over ${fit} as ${id}, which is worn on the ${other.region}, not the ${def.region}`);
      if (Object.keys(other.fits).length > 0) problems.push(`wearable ${def.id} fits over ${fit} as ${id}, which has fits of its own`);
    }
  }
  return problems;
}
