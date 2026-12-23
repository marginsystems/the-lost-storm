import type { RigRest, RigRestMoment } from './rig-types.ts';
import type { RigActionClip, RigDef, RigGait, RigStanceClips, RigStrikeClip } from './types.ts';

function actionClipNames(actions: Readonly<Record<string, RigActionClip>>): string[] {
  return Object.values(actions).flatMap((entry: RigActionClip): string[] => [entry.clip].concat((entry.others ?? []).map((other: RigStrikeClip): string => other.clip)));
}

function restClipNames(rest: RigRest | undefined): string[] {
  return rest === undefined ? [] : [rest.enter, rest.loop, ...rest.moments.map((moment: RigRestMoment): string => moment.clip)];
}

function stanceClipNames(stances: readonly RigStanceClips[]): string[] {
  return stances.flatMap((stance: RigStanceClips): string[] => [stance.idle, ...restClipNames(stance.rest), ...(stance.run === undefined ? [] : [stance.run]), ...actionClipNames(stance.actions), ...Object.values(stance.actionClipOverrides ?? {})]);
}

export function rigClipNames(rig: RigDef): string[] {
  const clips = rig.clips;
  const named: string[] = [clips.idle, ...restClipNames(clips.rest), clips.run, ...rig.gaits.map((gait: RigGait): string => gait.clip), ...clips.hit, ...clips.death, ...(clips.rise === null ? [] : [clips.rise]), ...actionClipNames(clips.actions), ...stanceClipNames(clips.unarmed === null ? [] : [clips.unarmed]), ...stanceClipNames(Object.values(clips.stances))];
  return [...new Set<string>(named)];
}

export function clipUrl(rig: RigDef, clip: string): string {
  return `${rig.clipFolder}/${clip}.glb`;
}
