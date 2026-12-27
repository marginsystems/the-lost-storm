import type { AnimationClip } from 'three';
import { rigClipNames } from '../../sim/content/clips.ts';
import type { RigActionClip, RigDef } from '../../sim/content/types.ts';
import type { ActionClip } from './character-library.ts';

export interface StreamPlan {
  readonly files: readonly string[];
  readonly first: Readonly<Record<string, RigActionClip>>;
  readonly later: ReadonlyMap<string, RigActionClip>;
}

export function streamPlan(base: RigDef, def: RigDef): StreamPlan {
  const first: Record<string, RigActionClip> = { ...def.clips.actions };
  const later: Map<string, RigActionClip> = new Map<string, RigActionClip>();
  if (base.clipFolder === '') return { files: [], first, later };
  const publicFiles: string[] = rigClipNames(base);
  for (const [key, entry] of Object.entries(first)) {
    if (entry.whileLoading === undefined || entry.others !== undefined || !publicFiles.includes(entry.clip)) continue;
    const substitute: RigActionClip | undefined = first[entry.whileLoading];
    if (substitute === undefined) continue;
    first[key] = substitute;
    later.set(key, entry);
  }
  const required: Set<string> = new Set(rigClipNames({ ...def, clips: { ...def.clips, actions: first } }));
  for (const [key, entry] of later) {
    if (required.has(entry.clip)) {
      later.delete(key);
      first[key] = entry;
    }
  }
  return { files: publicFiles.filter((file: string): boolean => required.has(file)), first, later };
}

export async function completeAction(actions: Map<string, ActionClip>, key: string, entry: RigActionClip, load: () => Promise<AnimationClip>): Promise<void> {
  const before: ActionClip | undefined = actions.get(key);
  const clip: AnimationClip = await load();
  if (actions.get(key) === before) actions.set(key, { clip, impactTime: clip.duration * entry.impactFraction });
}
