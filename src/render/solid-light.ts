import type { IUniform, Object3D } from 'three';
import { Color, DirectionalLight, HemisphereLight } from 'three';

const DAY = {
  sky: new Color(0.34, 0.39, 0.48),
  ground: new Color(0.13, 0.11, 0.1),
  key: new Color(1.05, 0.95, 0.8),
} as const;

export const SOLID_LIGHT: Readonly<Record<'uSky' | 'uGround' | 'uKey', IUniform<Color>>> = {
  uSky: { value: DAY.sky.clone() },
  uGround: { value: DAY.ground.clone() },
  uKey: { value: DAY.key.clone() },
};

const spell = ({ r, g, b }: Color): string => `vec3(${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)})`;

export const SOLID_LIGHT_DECLARE: string = `
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec3 uKey;
vec3 lightOr(vec3 given, vec3 missing) { return dot(given, vec3(1.0)) > 0.0 ? given : missing; }
`;

export const SOLID_LIGHT_READ: string = `
  vec3 keyLight = lightOr(uKey, ${spell(DAY.key)});
  vec3 skyLight = lightOr(uSky, ${spell(DAY.sky)});
  vec3 groundLight = lightOr(uGround, ${spell(DAY.ground)});
`;

export function followSceneLight(scene: Object3D): () => void {
  let sky: HemisphereLight | undefined;
  let key: DirectionalLight | undefined;
  return (): void => {
    sky ??= scene.children.find((child: Object3D): child is HemisphereLight => child instanceof HemisphereLight);
    key ??= scene.children.find((child: Object3D): child is DirectionalLight => child instanceof DirectionalLight);
    if (sky === undefined || key === undefined || sky.intensity + key.intensity <= 0) return;
    SOLID_LIGHT.uSky.value.copy(sky.color).multiplyScalar(sky.intensity / Math.PI);
    SOLID_LIGHT.uGround.value.copy(sky.groundColor).multiplyScalar(sky.intensity / Math.PI);
    SOLID_LIGHT.uKey.value.copy(key.color).multiplyScalar(key.intensity / Math.PI);
  };
}
