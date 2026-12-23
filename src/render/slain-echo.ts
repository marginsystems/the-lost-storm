import { Color, type Object3D, Vector3 } from 'three';
import { echoFade } from '../../sim/world/moments.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import type { GhostUniforms } from './ghost-material.ts';
import { easeInOut } from './motion-blend.ts';
import type { ParticleSystem } from './particles.ts';

export const SLAIN_ECHO = {
  wait: 1.1,
  time: 1.8,
  every: 0.05,
  until: 0.9,
  bright: 1.5,
} as const;

const MOTES = {
  count: 2,
  speed: { min: 0.05, max: 0.35 },
  lift: { min: 0.35, max: 1.25 },
  life: { min: 0.7, max: 1.5 },
  size: { min: 0.035, max: 0.085 },
  gravity: -0.5,
  drag: 0.9,
  spread: Math.PI * 2,
  jitter: 0.3,
} as const;

export type Fallen = Pick<MonsterState, 'alive' | 'yielded' | 'deadTime'>;

function burnt(time: number): number {
  return (time - SLAIN_ECHO.wait) / SLAIN_ECHO.time;
}

export function slainFade({ alive, yielded, deadTime }: Fallen): number {
  return alive || yielded ? 0 : easeInOut(burnt(deadTime));
}

export function echoGone(world: World, monster: MonsterState): number {
  return Math.max(echoFade(world, monster.id), slainFade(monster));
}

export function motesDue({ alive, yielded, deadTime }: Fallen, dt: number): boolean {
  const share: number = burnt(deadTime);
  if (alive || yielded || share <= 0 || share >= SLAIN_ECHO.until) return false;
  return Math.floor(deadTime / SLAIN_ECHO.every) > Math.floor((deadTime - dt) / SLAIN_ECHO.every);
}

export interface SlainEchoes {
  rise(fallen: Fallen, root: Object3D, ghost: Pick<GhostUniforms, 'tint'>, dt: number): void;
}

export function createSlainEchoes(particles: Pick<ParticleSystem, 'burst'> | null, random: () => number = Math.random): SlainEchoes {
  const at: Vector3 = new Vector3();
  const color: Color = new Color();
  const bonesOf: WeakMap<Object3D, readonly Object3D[]> = new WeakMap<Object3D, readonly Object3D[]>();
  const bones = (root: Object3D): readonly Object3D[] => {
    const known: readonly Object3D[] | undefined = bonesOf.get(root);
    if (known !== undefined) return known;
    const found: Object3D[] = [];
    root.traverse((part: Object3D): void => {
      if (part.type === 'Bone') found.push(part);
    });
    bonesOf.set(root, found);
    return found;
  };
  return {
    rise(fallen: Fallen, root: Object3D, ghost: Pick<GhostUniforms, 'tint'>, dt: number): void {
      if (particles === null || !motesDue(fallen, dt)) return;
      const body: readonly Object3D[] = bones(root);
      const bone: Object3D | undefined = body[Math.floor(random() * body.length)];
      if (bone === undefined) return;
      at.setFromMatrixPosition(bone.matrixWorld);
      particles.burst({ ...MOTES, x: at.x, y: at.y, z: at.z, color: color.copy(ghost.tint.value).multiplyScalar(SLAIN_ECHO.bright), dirX: 0, dirZ: 1 });
    },
  };
}
