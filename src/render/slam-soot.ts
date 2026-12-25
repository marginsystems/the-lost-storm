import { MathUtils } from 'three';
import type { Mote } from './hit-matter.ts';

export const SLAM_SOOT = {
  clouds: 14,
  uneven: 0.6,
  startShare: 0.24,
  height: 0.2,
  heightSpread: 0.25,
  speedMin: 0.9,
  speedMax: 1.7,
  drag: 2.6,
  riseMin: 0.2,
  riseMax: 1.2,
  gravity: -0.4,
  lifeMin: 0.35,
  lifeMax: 0.7,
  dimLife: 0.4,
  sizeMin: 0.18,
  sizeMax: 0.36,
  fullRadius: 3,
  leastSize: 0.35,
  colors: [0x5c4030, 0x46342a, 0x332a26],
  glow: 0.6,
  cover: 0.3,
} as const;

export function slamSoot(x: number, z: number, radius: number, light: number, density: number, random: () => number): Mote[] {
  const count: number = Math.round(SLAM_SOOT.clouds * density);
  const facing: number = random() * Math.PI * 2;
  const wide: number = MathUtils.clamp(radius / SLAM_SOOT.fullRadius, SLAM_SOOT.leastSize, 1);
  const longest: number = Math.max(SLAM_SOOT.lifeMin, SLAM_SOOT.lifeMax * MathUtils.lerp(SLAM_SOOT.dimLife, 1, Math.min(1, light)));
  return Array.from({ length: count }, (_: unknown, index: number): Mote => {
    const angle: number = facing + ((index + random() * SLAM_SOOT.uneven) / count) * Math.PI * 2;
    const speed: number = radius * MathUtils.lerp(SLAM_SOOT.speedMin, SLAM_SOOT.speedMax, random());
    return {
      kind: 'puff',
      x: x + Math.sin(angle) * radius * SLAM_SOOT.startShare,
      y: SLAM_SOOT.height + random() * SLAM_SOOT.heightSpread,
      z: z + Math.cos(angle) * radius * SLAM_SOOT.startShare,
      vx: Math.sin(angle) * speed,
      vy: MathUtils.lerp(SLAM_SOOT.riseMin, SLAM_SOOT.riseMax, random()),
      vz: Math.cos(angle) * speed,
      life: MathUtils.lerp(SLAM_SOOT.lifeMin, longest, random()),
      size: MathUtils.lerp(SLAM_SOOT.sizeMin, SLAM_SOOT.sizeMax, random()) * wide,
      stretch: 0,
      gravity: SLAM_SOOT.gravity,
      drag: SLAM_SOOT.drag,
      color: SLAM_SOOT.colors[Math.min(SLAM_SOOT.colors.length - 1, Math.floor(random() * SLAM_SOOT.colors.length))] ?? SLAM_SOOT.colors[0],
      glow: SLAM_SOOT.glow,
      cover: SLAM_SOOT.cover,
    };
  });
}
