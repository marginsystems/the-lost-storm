import type { IUniform } from 'three';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial } from 'three';
import type { Content, PropDef, ZoneDef } from '../../sim/content/types.ts';
import { glsl } from './glsl.ts';
import { liftAt } from './terrain-lift.ts';

interface LightBeamTuning {
  readonly tall: number;
  readonly sides: number;
  readonly rows: readonly number[];
  readonly narrow: number;
  readonly leanX: number;
  readonly leanZ: number;
  readonly shells: readonly number[];
  readonly strength: number;
  readonly edge: number;
  readonly footFrom: number;
  readonly footTo: number;
  readonly footLeast: number;
  readonly topFrom: number;
  readonly streaks: readonly (readonly [number, number, number])[];
  readonly streakLeast: number;
  readonly streakMost: number;
}

export const LIGHT_BEAM: LightBeamTuning = {
  tall: 13,
  sides: 28,
  rows: [0, 0.12, 0.3, 0.6, 1],
  narrow: 0.62,
  leanX: 0.24,
  leanZ: -0.14,
  shells: [1, 0.62, 0.3],
  strength: 0.1,
  edge: 1.7,
  footFrom: 0,
  footTo: 2.6,
  footLeast: 0.18,
  topFrom: 0.55,
  streaks: [[3, 0.11, 0.42], [7, -0.17, 0.33], [13, 0.07, 0.25]],
  streakLeast: 0.45,
  streakMost: 1.35,
};

export interface BeamSite {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly color: string;
}

export interface LightBeams {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  update(time: number): void;
  dispose(): void;
}

export function beamSites(content: Content, zone: ZoneDef): readonly BeamSite[] {
  return zone.props.flatMap((placed: ZoneDef['props'][number]): readonly BeamSite[] => {
    const def: PropDef | undefined = content.props.get(placed.prop);
    if (def?.light?.form !== 'beam') return [];
    return [{ x: placed.x, y: placed.y + liftAt(zone, placed.x, placed.z), z: placed.z, radius: def.light.radius, color: def.light.color }];
  });
}

export function beamGeometry(sites: readonly BeamSite[]): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const places: number[] = [];
  const indices: number[] = [];
  const color: Color = new Color();
  sites.forEach((site: BeamSite, order: number): void => {
    color.set(site.color);
    for (const shell of LIGHT_BEAM.shells) {
      const first: number = positions.length / 3;
      for (const row of LIGHT_BEAM.rows) {
        const height: number = row * LIGHT_BEAM.tall;
        const radius: number = site.radius * shell * (1 + (LIGHT_BEAM.narrow - 1) * row);
        for (let side: number = 0; side <= LIGHT_BEAM.sides; side += 1) {
          const angle: number = (side / LIGHT_BEAM.sides) * Math.PI * 2;
          positions.push(site.x + LIGHT_BEAM.leanX * height + Math.cos(angle) * radius, site.y + height, site.z + LIGHT_BEAM.leanZ * height + Math.sin(angle) * radius);
          normals.push(Math.cos(angle), 0, Math.sin(angle));
          colors.push(color.r, color.g, color.b);
          places.push(angle, height, order + shell);
        }
      }
      const across: number = LIGHT_BEAM.sides + 1;
      for (let row: number = 0; row < LIGHT_BEAM.rows.length - 1; row += 1) {
        for (let side: number = 0; side < LIGHT_BEAM.sides; side += 1) {
          const at: number = first + row * across + side;
          indices.push(at, at + across, at + 1, at + 1, at + across, at + across + 1);
        }
      }
    }
  });
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute('beam', new BufferAttribute(new Float32Array(places), 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

const VERTEX: string = [
  'attribute vec3 color;',
  'attribute vec3 beam;',
  'varying vec3 vColor;',
  'varying vec3 vBeam;',
  'varying vec3 vFacing;',
  'varying vec3 vAway;',
  'void main() {',
  '  vec4 seen = modelViewMatrix * vec4( position, 1.0 );',
  '  vColor = color;',
  '  vBeam = beam;',
  '  vFacing = normalMatrix * normal;',
  '  vAway = -seen.xyz;',
  '  gl_Position = projectionMatrix * seen;',
  '}',
].join('\n');

const STREAKS: string = LIGHT_BEAM.streaks.map(([count, speed, share]: readonly [number, number, number]): string => `${glsl(share)} * sin( vBeam.x * ${glsl(count)} + uTime * ${glsl(speed)} + vBeam.z * ${glsl(count)} )`).join(' + ');

const FRAGMENT: string = [
  'uniform float uTime;',
  'varying vec3 vColor;',
  'varying vec3 vBeam;',
  'varying vec3 vFacing;',
  'varying vec3 vAway;',
  'void main() {',
  `  float body = pow( abs( dot( normalize( vFacing ), normalize( vAway ) ) ), ${glsl(LIGHT_BEAM.edge)} );`,
  `  float streak = mix( ${glsl(LIGHT_BEAM.streakLeast)}, ${glsl(LIGHT_BEAM.streakMost)}, 0.5 + 0.5 * ( ${STREAKS} ) );`,
  `  float foot = mix( ${glsl(LIGHT_BEAM.footLeast)}, 1.0, smoothstep( ${glsl(LIGHT_BEAM.footFrom)}, ${glsl(LIGHT_BEAM.footTo)}, vBeam.y ) ) * smoothstep( 0.0, ${glsl(LIGHT_BEAM.footLeast)}, vBeam.y );`,
  `  float top = 1.0 - smoothstep( ${glsl(LIGHT_BEAM.tall * LIGHT_BEAM.topFrom)}, ${glsl(LIGHT_BEAM.tall)}, vBeam.y );`,
  `  gl_FragColor = vec4( vColor * body * streak * foot * top * ${glsl(LIGHT_BEAM.strength)}, 1.0 );`,
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

export function createLightBeams(content: Content, zone: ZoneDef): LightBeams | null {
  const sites: readonly BeamSite[] = beamSites(content, zone);
  if (sites.length === 0) return null;
  const time: IUniform<number> = { value: 0 };
  const material: ShaderMaterial = new ShaderMaterial({ name: 'light-beam', vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uTime: time }, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  const mesh: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(beamGeometry(sites), material);
  mesh.matrixAutoUpdate = false;
  return {
    mesh,
    update(now: number): void {
      time.value = now;
    },
    dispose(): void {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
