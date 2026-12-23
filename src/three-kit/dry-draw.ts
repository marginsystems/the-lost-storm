import type { Camera, Object3D } from 'three';
import { Scene } from 'three';

export interface DryRenderer {
  render: (scene: Object3D, camera: Camera) => void;
  clear: (color?: boolean, depth?: boolean, stencil?: boolean) => void;
  compileAsync: (scene: Object3D, camera: Camera, targetScene?: Scene | null) => Promise<Object3D>;
}

const dry: WeakSet<object> = new WeakSet<object>();

export function isDryRun(renderer: object): boolean {
  return dry.has(renderer);
}

export function compileWhatDraws(renderer: DryRenderer, skip: (scene: Object3D) => boolean, draw: () => void): Promise<void> {
  const render: DryRenderer['render'] = renderer.render;
  const clear: DryRenderer['clear'] = renderer.clear;
  const compiling: Promise<Object3D>[] = [];
  renderer.render = (scene: Object3D, camera: Camera): void => {
    if (!skip(scene)) compiling.push(renderer.compileAsync(scene, camera, scene instanceof Scene ? scene : null));
  };
  renderer.clear = (): void => undefined;
  dry.add(renderer);
  try {
    draw();
  } finally {
    dry.delete(renderer);
    renderer.render = render;
    renderer.clear = clear;
  }
  return Promise.allSettled(compiling).then((): void => undefined);
}
