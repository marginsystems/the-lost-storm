import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, BufferAttribute, BufferGeometry, Color, Group, MeshStandardMaterial, Quaternion, Skeleton, SkinnedMesh } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { RigChain } from '../../sim/content/rig-types.ts';
import { must } from '../../test/support.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet, RigInstance } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { createGhostUniforms, type GhostUniforms } from './ghost-material.ts';

const DT: number = 1 / 60;
const STRIDE: number = 0.09;
const HAIR: readonly string[] = ['hair_1', 'hair_2'];
const CLOTH: readonly string[] = ['drape_1', 'drape_2'];

function chain(bones: readonly string[], hangs: boolean): RigChain {
  return { bones, stiffness: 20, tipStiffness: 8, damping: 5, drag: 1.4, gravity: 0.7, wind: 0, radius: 0.02, maxAngleDegrees: 40, ...(hangs ? { hangs } : {}) };
}

function body(): Group {
  const root: Group = new Group();
  const hips: Bone = new Bone();
  hips.name = 'hips';
  hips.position.y = 1;
  root.add(hips);
  const bones: Bone[] = [hips];
  const positions: number[] = [];
  const joints: number[] = [];
  for (const [side, names] of [HAIR, CLOTH].entries()) {
    let parent: Bone = hips;
    for (const [link, name] of names.entries()) {
      const bone: Bone = new Bone();
      bone.name = name;
      bone.position.set(link === 0 ? side - 0.5 : 0, link === 0 ? 0 : -0.3, 0);
      parent.add(bone);
      for (const [across, down] of [[-0.02, 0.02], [0.02, 0.02], [0, 0.3]] as const) {
        positions.push(side - 0.5 + across, 1 - link * 0.3 - down, 0);
        joints.push(bones.length, 0, 0, 0);
      }
      bones.push(bone);
      parent = bone;
    }
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(joints), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(joints.map((_: number, index: number): number => (index % 4 === 0 ? 1 : 0))), 4));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));
  return root;
}

function swung(ghost: GhostUniforms | null): (name: string) => number {
  const base = must(loadContent().rigs.get('hero_man'), 'hero_man');
  const def = { ...base, dynamics: { chains: [chain(HAIR, false), chain(CLOTH, true)], colliders: [] } };
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const clips: RigClipSet = { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template: body(), clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables: new Map() };
  const rig: RigInstance = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost, feather: false });
  for (let frame: number = 0; frame < 30; frame += 1) {
    rig.restoreSecondaryMotion?.();
    rig.root.position.z += STRIDE;
    rig.stepSecondaryMotion?.(DT, STRIDE / DT, 0, true);
  }
  return (name: string): number => must(rig.model.getObjectByName(name), name).quaternion.angleTo(new Quaternion());
}

void test('another player\'s cloth trails as they run, and their hair springs stay off', (): void => {
  const own = swung(null);
  const other = swung(createGhostUniforms(new Color('#ffffff'), 0));
  const [strand = '', cloth = ''] = [HAIR[0], CLOTH[0]];
  assert.ok(own(cloth) > 0.05, `${own(cloth)}`);
  assert.ok(own(strand) > 0.05, `${own(strand)}`);
  assert.ok(Math.abs(other(cloth) - own(cloth)) < 1e-6, `${other(cloth)}`);
  assert.equal(other(strand), 0);
});
