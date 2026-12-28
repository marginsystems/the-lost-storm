import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { RigLook } from './character-loader.ts';
import type { LoadedRig } from './character-library.ts';

const CLOAK = {
  across: 32, down: 18, shoulder: 0.245, lip: 0.043, fasten: 0.145, seam: 0.084,
  run: 6.5, tuck: 0.09, lift: 0.38, swell: 0.20, float: 0.18, fold: 0.031, flutter: 0.007,
  breeze: 2.4, gust: 5.8, billow: 3.2, ripple: 7.2, pleats: 5, loose: 0.17, slant: 0.047,
  hem: 0.039, fray: 0.011, drag: 0.083, lead: 15,
  drapeRate: 11, teleport: 1.8, gap: 0.16, still: 0.0001, near: 0.55,
  thickness: 0.055, protection: 0.017, reach: 0.79, flat: 0.56,
  knight: { yarn: '#781c22', length: 1.06, width: 0.35, fringe: 0.17 },
  warden: { yarn: '#22394e', length: 1.28, width: 0.49, fringe: 0.23 },
} as const;

export const CLOAK_SOURCE: MeshStandardMaterial = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.81, metalness: 0 });

export interface TravelCloak {
  equip(wearing: boolean): void;
  step(dt: number): void;
  dispose(): void;
}

export function fitCloak(rig: LoadedRig, look: RigLook, root: Object3D, model: Object3D, materials: MeshStandardMaterial[], shade: (source: MeshStandardMaterial) => MeshStandardMaterial): TravelCloak | null {
  const captain: boolean = look.enemy !== undefined && look.enemy.boss !== null;
  if (look.ghost !== null || rig.privateBody === true || rig.def.frame !== 'man' || (!captain && look.hero === undefined)) return null;
  const wool: MeshStandardMaterial = shade(CLOAK_SOURCE);
  const mantle: TravelCloak | null = travelCloak(root, model, wool, captain);
  if (mantle === null) wool.dispose();
  else materials.push(wool);
  return mantle;
}

function weave(material: MeshStandardMaterial): void {
  const shade = material.onBeforeCompile.bind(material);
  const key: string = material.customProgramCacheKey();
  material.customProgramCacheKey = (): string => key + '-woven-rain-cloak';
  material.onBeforeCompile = (shader, renderer): void => {
    shade(shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec2 vWeave;\nvoid main() {\n  vWeave = uv;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec2 vWeave;\nvoid main() {').replace('#include <normal_fragment_maps>', `
#include <normal_fragment_maps>
{
  vec2 span = abs(vWeave - vec2(0.5, 0.0));
  vec2 footprint = max(fwidth(vWeave), vec2(0.00001));
  float width = max(footprint.x, footprint.y);
  float border = min(0.5 - span.x, (1.0 - span.y) * 1.5);
  float cord = min(abs(border - 0.038), abs(border - 0.078) + 0.005);
  float edging = 1.0 - smoothstep(0.009, 0.011 + width, cord);
  float hook = abs(span.y - 0.36) * 0.75;
  float crest = abs(span.x + hook - 0.135);
  float rune = min(crest, max(span.x, hook - 0.2));
  float stitch = max(edging, 1.0 - smoothstep(0.009, 0.014 + width, rune));
  stitch *= min(1.0, 0.026 / width);
  float twill = sin(930.0 * (vWeave.x + vWeave.y * 1.35)) * (1.0 - smoothstep(0.0003, 0.003, width));
  float wet = smoothstep(0.56, 1.0, vWeave.y);
  float scuff = sin(71.0 * span.x + 3.0 * sin(13.0 * span.y));
  diffuseColor.rgb *= 0.85 - 0.39 * wet + 0.07 * twill + 0.05 * scuff;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.19, 0.067), stitch * (0.73 + scuff * 0.22));
  roughnessFactor = mix(0.84 - 0.26 * wet + 0.07 * twill, 0.39, stitch);
  metalnessFactor = 0.45 * stitch;
}
`);
  };
}

function cutPanel(): BufferGeometry {
  const mesh = new BufferGeometry();
  const { across, down } = CLOAK;
  const count: number = (across + 1) * (down + 1);
  const uv = new BufferAttribute(new Float32Array(count * 2), 2);
  const indices: number[] = [];
  for (let row: number = 0; row <= down; row++) {
    for (let col: number = 0; col <= across; col++) {
      const i: number = row * (across + 1) + col;
      uv.setXY(i, col / across, row / down);
      if (row === 0 || col === 0) continue;
      const up: number = i - across - 1;
      indices.push(up - 1, up, i, up - 1, i, i - 1);
    }
  }
  mesh.setIndex(indices);
  mesh.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage));
  mesh.setAttribute('uv', uv);
  return mesh;
}

interface Rib {
  readonly at: Vector3;
  readonly side: Vector3;
  readonly fraction: number;
}

export function travelCloak(root: Object3D, model: Object3D, material: MeshStandardMaterial, boss: boolean): TravelCloak | null {
  const left = model.getObjectByName('upperarm_l');
  const right = model.getObjectByName('upperarm_r');
  const hips = model.getObjectByName('pelvis');
  if (left === undefined || right === undefined || hips === undefined) return null;
  const cut = boss ? CLOAK.warden : CLOAK.knight;
  material.color.set(cut.yarn);
  weave(material);
  const mesh = new Mesh(cutPanel(), material);
  mesh.name = 'Travel cloak';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.visible = false;
  const positions = mesh.geometry.getAttribute('position');
  const ribs: Rib[] = Array.from({ length: CLOAK.down + 1 }, (_: unknown, i: number): Rib => ({ at: new Vector3(), side: new Vector3(), fraction: i / CLOAK.down }));
  const shoulder = new Vector3();
  const side = new Vector3();
  const back = new Vector3();
  const hip = new Vector3();
  const up = new Vector3();
  const anchor = new Vector3();
  const start = new Vector3();
  const vertex = new Vector3();
  const free = new Vector3();
  const desired = new Vector3();
  const delta = new Vector3();
  const rootAt = new Vector3();
  const previous = new Vector3();
  const velocity = new Vector3();
  const local = new Matrix4();
  let ready: boolean = false;
  let time: number = 0;
  const release = (): void => {
    ready = false;
    time = 0;
  };
  root.addEventListener('removed', release);
  const step = (dt: number): void => {
    if (mesh.parent === null) return;
    if (!root.visible) {
      ready = false;
      return;
    }
    left.getWorldPosition(side);
    right.getWorldPosition(shoulder);
    hips.getWorldPosition(hip);
    const scale: number = model.scale.x * root.scale.x;
    if (scale < CLOAK.still) return;
    local.copy(root.matrixWorld).invert();
    rootAt.setFromMatrixPosition(root.matrixWorld);
    const fresh: boolean = !ready || dt > CLOAK.gap || previous.distanceTo(rootAt) > CLOAK.teleport * scale;
    if (fresh) velocity.setScalar(0);
    else if (dt > 0) velocity.lerp(delta.subVectors(rootAt, previous).divideScalar(dt).clampLength(0, CLOAK.run * scale), -Math.expm1(-CLOAK.lead * dt));
    previous.copy(rootAt);
    time += dt;
    shoulder.lerp(side, 0.5);
    side.sub(shoulder).normalize();
    up.subVectors(shoulder, hip).normalize();
    back.crossVectors(up, side).normalize();
    side.crossVectors(back, up).normalize();
    start.copy(shoulder).addScaledVector(back, scale * CLOAK.fasten).addScaledVector(up, scale * CLOAK.lip);
    const speed: number = velocity.length() / (CLOAK.run * scale);
    const stretch: number = Math.min(1, Math.max(0, -velocity.dot(back) / (CLOAK.run * scale)));
    const length: number = cut.length * scale;
    const pitch: number = length / CLOAK.down;
    const floor: number = rootAt.y + CLOAK.protection * scale;
    const lift: number = Math.max(0, 1 - up.y);
    const settle: number = Math.max(0, Math.min(1, 1 - lift * CLOAK.flat));
    const wind: number = Math.sin(time * CLOAK.breeze) * CLOAK.fold;
    const spine: number = shoulder.distanceTo(hip);
    let above: Vector3 = start;
    for (const rib of ribs) {
      const v: number = rib.fraction;
      const fall: number = v * length;
      const loosen: number = v * v;
      const ease: number = fresh || v === 0 ? 1 : -Math.expm1(-dt * CLOAK.drapeRate / v);
      const drag: number = Math.sin(time * CLOAK.gust - v * CLOAK.billow);
      const gather: number = Math.min(1, v / CLOAK.near);
      const width: number = scale * (CLOAK.shoulder + (cut.width - CLOAK.shoulder) * gather);
      const kick: number = (CLOAK.swell * speed + CLOAK.float * stretch + wind) * loosen;
      desired.copy(start).addScaledVector(up, -fall);
      free.copy(start);
      free.y -= fall;
      desired.lerp(free, settle * gather);
      desired.addScaledVector(back, scale * (CLOAK.seam * gather + kick));
      desired.addScaledVector(side, scale * loosen * (wind + drag * CLOAK.fold));
      desired.addScaledVector(velocity, -loosen * CLOAK.drag);
      desired.y += scale * loosen * speed * CLOAK.lift * settle * stretch;
      if (fresh) rib.at.copy(desired);
      else rib.at.lerp(desired, ease);
      rib.side.lerp(side, ease).normalize();
      anchor.copy(start).addScaledVector(up, -Math.min(fall, spine));
      const away: number = delta.subVectors(rib.at, anchor).dot(back);
      rib.at.addScaledVector(back, Math.max(0, scale * CLOAK.thickness * gather - away));
      if (v > 0) {
        delta.subVectors(rib.at, above).clampLength(pitch * CLOAK.reach, pitch);
        rib.at.copy(above).add(delta);
      }
      rib.at.y = Math.max(floor, rib.at.y);
      above = rib.at;
      for (let col: number = 0; col <= CLOAK.across; col++) {
        const s: number = col * 2 / CLOAK.across - 1;
        const bias: number = s * s;
        const fold: number = Math.sin(s * Math.PI * CLOAK.pleats + v * CLOAK.loose + wind);
        const ripple: number = Math.sin(s * CLOAK.ripple + time * CLOAK.gust - v * CLOAK.billow);
        const notch: number = cut.fringe * Math.max(0, 1 - Math.abs(s + CLOAK.loose) * CLOAK.ripple);
        const hem: number = notch + bias * CLOAK.hem + s * CLOAK.slant + CLOAK.fray * Math.cos(col * CLOAK.gust);
        vertex.copy(rib.at).addScaledVector(rib.side, s * width);
        vertex.addScaledVector(back, scale * (fold * CLOAK.fold + ripple * CLOAK.flutter * gather - bias * CLOAK.tuck));
        vertex.addScaledVector(up, scale * (hem * loosen * loosen - bias * CLOAK.seam * (1 - gather)));
        vertex.y = Math.max(floor, vertex.y);
        vertex.applyMatrix4(local);
        positions.setXYZ(Math.round(v * CLOAK.down) * (CLOAK.across + 1) + col, vertex.x, vertex.y, vertex.z);
      }
    }
    positions.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.visible = true;
    ready = true;
  };
  return {
    equip(wearing: boolean): void {
      if (wearing === (mesh.parent !== null)) return;
      ready = false;
      if (wearing) {
        root.add(mesh);
        step(0);
      } else mesh.removeFromParent();
    },
    step,
    dispose(): void {
      root.removeEventListener('removed', release);
      mesh.removeFromParent();
      mesh.geometry.dispose();
    },
  };
}
