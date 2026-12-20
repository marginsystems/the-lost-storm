import type { Group, Mesh, Scene } from 'three';
import { disposeObject } from './effect-shapes.ts';

export type AddTransient = (object: Mesh | Group, duration: number, tick: (t: number) => void, owner: number | null) => void;

interface Transient {
  readonly object: Mesh | Group;
  readonly duration: number;
  readonly tick: (t: number) => void;
  age: number;
  owner: number | null;
}

export interface Transients {
  readonly add: AddTransient;
  readonly cancel: (owner: number) => void;
  readonly update: (dt: number) => void;
  readonly clear: () => void;
}

export function createTransients(scene: Scene): Transients {
  const transients: Transient[] = [];
  return {
    add: (object: Mesh | Group, duration: number, tick: (t: number) => void, owner: number | null): void => {
      scene.add(object);
      tick(0);
      transients.push({ object, duration, tick, age: 0, owner });
    },
    cancel: (owner: number): void => {
      for (const transient of transients) if (transient.owner === owner) transient.age = transient.duration;
    },
    update: (dt: number): void => {
      for (const transient of transients) {
        transient.age += dt;
        if (transient.age < transient.duration) transient.tick(transient.age / transient.duration);
        else disposeObject(transient.object);
      }
      for (let index: number = transients.length - 1; index >= 0; index -= 1) {
        const transient: Transient | undefined = transients[index];
        if (transient !== undefined && transient.age >= transient.duration) transients.splice(index, 1);
      }
    },
    clear: (): void => {
      for (const transient of transients) disposeObject(transient.object);
      transients.length = 0;
    },
  };
}
