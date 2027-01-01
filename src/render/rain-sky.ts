import type { IUniform, Object3D, Texture } from 'three';
import { GLSL3, Mesh, PlaneGeometry, RawShaderMaterial, RepeatWrapping, SRGBColorSpace } from 'three';
import { STORM_SKY } from '../title-gate/panorama.ts';
import { browserImageLoad } from './bitmap-texture.ts';
import { glsl } from './glsl.ts';
import type { CloudCover } from './rain-mirror.ts';
import { SOLID_LIGHT } from './solid-light.ts';
import { PUDDLES } from './rain-steps.ts';

const OVERCAST = {
  width: 2, order: 800, over: 100000, anisotropy: 16,
  west: -16, south: 10, lift: 1.44, flash: 0.9, limit: 1.7,
  red: 1.53, green: 1.21, blue: 0.81,
} as const;

export const RAIN_LONGITUDE: number = STORM_SKY.centre - Math.atan2(OVERCAST.south, OVERCAST.west) / (Math.PI * 2);

const VERTEX: string = `
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
in vec3 position;
out vec3 vSkyRay;
void main() {
  vec2 span = vec2(projectionMatrix[0].x, projectionMatrix[1].y);
  vSkyRay = vec3((position.xy + projectionMatrix[2].xy) / span, -1.0) * mat3(viewMatrix);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

const SKY: string = `
precision highp float;
uniform sampler2D uPhotograph;
uniform vec3 uSky;
uniform float uCover;
in vec3 vSkyRay;
layout(location = 0) out vec4 cloudColour;
void main() {
  vec3 ray = normalize(vSkyRay);
  float u = ${glsl(RAIN_LONGITUDE)} + 0.5 + atan(-ray.z, -ray.x) / ${glsl(Math.PI * 2)};
  float v = 0.5 + asin(clamp(ray.y, 0.0, 1.0)) / ${glsl(Math.PI)};
  vec2 cloudUv = vec2(u, v);
  vec2 dx = dFdx(cloudUv);
  vec2 dy = dFdy(cloudUv);
  dx.x -= floor(dx.x + 0.5);
  dy.x -= floor(dy.x + 0.5);
  vec3 colour = textureGrad(uPhotograph, cloudUv, dx, dy).rgb;
  vec3 scale = vec3(${glsl(OVERCAST.red)}, ${glsl(OVERCAST.green)}, ${glsl(OVERCAST.blue)});
  float power = ${glsl(OVERCAST.lift)} + min(${glsl(OVERCAST.limit)}, uSky.b) * ${glsl(OVERCAST.flash)};
  cloudColour = vec4(colour * scale * power, uCover);
}`;

interface Photograph {
  readonly loaded: Promise<Texture>;
  users: number;
}

type CloudSheet = Mesh<PlaneGeometry, RawShaderMaterial>;

export interface RainSky {
  readonly plane: CloudSheet;
  readonly cover: CloudCover;
  readonly ready: Promise<void>;
  dispose(): void;
}

interface CloudSheets extends CloudCover {
  readonly plane: CloudSheet;
  readonly over: CloudSheet;
  dispose(): void;
}

function cloudSheet(geometry: PlaneGeometry, image: IUniform<Texture | null>, uCover: IUniform<number>): CloudSheet {
  const material: RawShaderMaterial = new RawShaderMaterial({
    glslVersion: GLSL3,
    uniforms: { uPhotograph: image, uSky: SOLID_LIGHT.uSky, uCover },
    vertexShader: VERTEX,
    fragmentShader: SKY,
    depthWrite: false,
    toneMapped: false,
  });
  const sheet: CloudSheet = new Mesh(geometry, material);
  sheet.frustumCulled = false;
  sheet.visible = false;
  return sheet;
}

export function cloudSheets(image: IUniform<Texture | null>): CloudSheets {
  const geometry: PlaneGeometry = new PlaneGeometry(OVERCAST.width, OVERCAST.width);
  const plane: CloudSheet = cloudSheet(geometry, image, { value: 1 });
  plane.renderOrder = OVERCAST.order;
  plane.name = 'Cloud reflection';
  const uCover: IUniform<number> = { value: 0 };
  const over: CloudSheet = cloudSheet(geometry, image, uCover);
  over.material.transparent = true;
  over.material.depthTest = false;
  over.renderOrder = OVERCAST.over;
  over.name = 'Clouds over the reflection';
  return {
    plane,
    over,
    lay(share: number): void {
      over.visible = share > 0;
      uCover.value = share;
    },
    dispose(): void {
      for (const sheet of [plane, over]) {
        sheet.removeFromParent();
        sheet.material.dispose();
      }
      geometry.dispose();
    },
  };
}

let cached: Photograph | null = null;

function picture(): Photograph {
  if (cached === null) {
    const source: Promise<Texture> = new Promise<Texture>((resolve, reject): void => {
      browserImageLoad(STORM_SKY.url, resolve, (): void => reject(new Error('The cloud panorama could not be loaded')));
    });
    const loaded: Promise<Texture> = source.then((map: Texture): Texture => {
      map.wrapS = RepeatWrapping;
      map.anisotropy = OVERCAST.anisotropy;
      map.colorSpace = SRGBColorSpace;
      return map;
    });
    cached = { loaded, users: 0 };
  }
  cached.users++;
  return cached;
}

export function rainSky(root: Object3D, rain: number, wet: number): RainSky | null {
  if (rain <= 0 || wet <= PUDDLES.wetFrom || typeof document === 'undefined') return null;
  const photo: Photograph = picture();
  const image: { value: Texture | null } = { value: null };
  const sheets: CloudSheets = cloudSheets(image);
  let released: boolean = false;
  const ready: Promise<void> = photo.loaded.then((map: Texture): void => {
    if (released) return;
    image.value = map;
    root.add(sheets.plane, sheets.over);
    return undefined;
  }).catch((): void => {
    if (cached === photo) cached = null;
  });
  return {
    plane: sheets.plane, cover: sheets, ready,
    dispose(): void {
      if (released) return;
      released = true;
      sheets.dispose();
      if (--photo.users > 0) return;
      if (cached === photo) cached = null;
      void photo.loaded.then((map: Texture): void => map.dispose(), (): void => undefined);
    },
  };
}
