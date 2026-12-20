import type { AnimationClip } from 'three';
import type { RigDef, RigGait } from '../../sim/content/types.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import { easeInOut } from './motion-blend.ts';

const JOG = {
  name: 'Jog_Fwd_Loop',
  steps: 2,
  toeOff: 5 / 14,
  contactSpeed: 6.4,
  maxStretch: 0.35,
  rightContact: 0.55,
  leftContact: 0.34,
} as const;

function mageRun(clip: AnimationClip): AnimationClip {
  const copy: AnimationClip = clip.clone();
  const cycle: number = 2 * Math.PI / clip.duration;
  const shift = (time: number): number => {
    const phase: number = time * cycle;
    const right: number = (1 + Math.cos(phase)) / 2;
    const contact: number = JOG.leftContact + (JOG.rightContact - JOG.leftContact) * right;
    return time - contact * Math.sin(phase * JOG.steps) / (cycle * JOG.steps);
  };
  for (const track of copy.tracks) track.times = track.times.map(shift);
  return copy;
}

export function weightJog(def: RigDef, clip: AnimationClip): AnimationClip {
  if (clip.duration <= 0) return clip;
  if (def.id === MAGE_RIG && (clip.name === 'combat_run_01' || clip.name === 'mage_crossbow_carry_run')) return mageRun(clip);
  if (clip.name !== JOG.name) return clip;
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
