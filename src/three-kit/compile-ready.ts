import type { Camera, Material, Object3D, Scene } from 'three';
import type { Timers } from '../backend/backend.ts';

export const COMPILE_READY = {
  pollMs: 10,
  longestMs: 60_000,
} as const;

export interface CompileOwner {
  compile(target: Object3D, viewer: Camera, lit: Scene): ReadonlySet<Material>;
  readonly properties: { get(object: unknown): unknown };
}

function programsOf(owner: CompileOwner, material: Material): readonly unknown[] {
  const kept: unknown = owner.properties.get(material);
  const programs: unknown = typeof kept === 'object' && kept !== null ? Reflect.get(kept, 'programs') : undefined;
  return programs instanceof Map ? [...programs.values()] : [];
}

function pending(program: unknown): boolean {
  if (typeof program !== 'object' || program === null) return false;
  const check: unknown = Reflect.get(program, 'isReady');
  return typeof check === 'function' && Reflect.apply(check, program, []) !== true;
}

export function compileUntilReady(owner: CompileOwner, target: Object3D, viewer: Camera, lit: Scene, timers: Timers): Promise<Object3D> {
  let left: readonly Material[] = [...owner.compile(target, viewer, lit)];
  const stillPending = (): boolean => {
    left = left.filter((material: Material): boolean => programsOf(owner, material).some(pending));
    return left.length > 0;
  };
  if (!stillPending()) return Promise.resolve(target);
  return new Promise<Object3D>((resolve: (compiled: Object3D) => void): void => {
    let stopPolling: (() => void) | null = null;
    const stopWaiting: () => void = timers.after(COMPILE_READY.longestMs, (): void => {
      stopPolling?.();
      resolve(target);
    });
    const check = (): void => {
      if (stillPending()) {
        stopPolling = timers.after(COMPILE_READY.pollMs, check);
        return;
      }
      stopWaiting();
      resolve(target);
    };
    stopPolling = timers.after(COMPILE_READY.pollMs, check);
  });
}
