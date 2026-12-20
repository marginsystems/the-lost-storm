import type { AnimationClip } from 'three';
import type { RigDef, RigGait } from '../../sim/content/types.ts';
import { easeInOut } from './motion-blend.ts';

const JOG = {
  name: 'Jog_Fwd_Loop',
  steps: 2,
  toeOff: 5 / 14,
  contactSpeed: 6.4,
  maxStretch: 0.35,
} as const;

export function weightJog(def: RigDef, clip: AnimationClip): AnimationClip {
  if (clip.name !== JOG.name || clip.duration <= 0) return clip;
  const gait: RigGait | undefined = def.gaits.find((entry: RigGait): boolean => entry.clip === clip.name && entry.stride !== null);
  if (gait === undefined) return clip;
  const stretch: number = Math.min(JOG.maxStretch, Math.max(0, JOG.contactSpeed / gait.groundSpeed - 1));
  if (stretch === 0) return clip;
  const copy: AnimationClip = clip.clone();
  const step: number = clip.duration / JOG.steps;
  const weightedTime = (time: number): number => {
    const phase: number = (time % step) / step;
    const flight: number = easeInOut((phase - JOG.toeOff) / (1 - JOG.toeOff));
    return time + step * stretch * (phase - flight);
  };
  for (const track of copy.tracks) track.times = track.times.map(weightedTime);
  return copy;
}
