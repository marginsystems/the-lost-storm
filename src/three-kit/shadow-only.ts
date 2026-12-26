import type { Camera, Light, Material, Scene } from 'three';

export interface ShadowDrawer {
  render(lights: Light[], scene: Scene, camera: Camera): void;
}

export interface ShadowOnly {
  during(draw: () => void): void;
}

export function shadowOnly(drawer: ShadowDrawer, material: Pick<Material, 'visible'>): ShadowOnly {
  const cast: ShadowDrawer['render'] = drawer.render.bind(drawer);
  const shown = (on: boolean, work: () => void): void => {
    const before: boolean = material.visible;
    material.visible = on;
    try {
      work();
    } finally {
      material.visible = before;
    }
  };
  drawer.render = (lights: Light[], scene: Scene, camera: Camera): void => shown(true, (): void => cast(lights, scene, camera));
  return { during: (draw: () => void): void => shown(false, draw) };
}
