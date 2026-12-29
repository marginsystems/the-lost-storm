import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, BufferGeometry, Group, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import { DEFAULT_PROPORTIONS, PROPORTION_LIMIT } from '../../sim/appearance.ts';
import { createHeroPhysique } from './hero-physique.ts';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import type { LoadedRig } from './character-library.ts';
import { createMantle } from './hero-mantle.ts';

const CONTENT = loadContent();
const HUMAN = ['pelvis', 'spine_01', 'spine_03', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'thigh_l', 'thigh_r'];
const DAWN = ['DEF-spine', 'DEF-spine001', 'DEF-spine003', 'DEF-shoulderL', 'DEF-shoulderR', 'DEF-upper_armL', 'DEF-upper_armR', 'DEF-thighL', 'DEF-thighR'];

function isSkin(mesh: unknown): mesh is SkinnedMesh {
  return mesh instanceof SkinnedMesh;
}

for (const hero of CONTENT.player.heroes) {
  void test(`${hero.name} keeps the coat on the rig through strikes, wardrobe swaps and reduced motion`, (): void => {
    const def = must(CONTENT.rigs.get(hero.rig), hero.id);
    const names: string[] = def.frame === 'mage' ? DAWN : HUMAN;
    const template: Group = new Group();
    const anchor: SkinnedMesh = new SkinnedMesh(new BufferGeometry(), new MeshStandardMaterial());
    const skeleton: Skeleton = new Skeleton(names.map((name: string): Bone => {
      const bone: Bone = new Bone();
      bone.name = name;
      return bone;
    }));
    anchor.bind(skeleton);
    template.add(anchor);
    const idle: AnimationClip = new AnimationClip('idle', 1, []);
    const rig: LoadedRig = {
      template, def, bodyParts: [], bodyMasks: new Map(), fitted: new Map(),
      clips: { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() },
    };
    const physique = def.frame === 'mage' ? must(createHeroPhysique('mage', DEFAULT_PROPORTIONS, false), hero.id) : null;
    const mantle = must(createMantle({ rig, player: CONTENT, anchor, physique, shadows: true, shade: (m: MeshStandardMaterial): MeshStandardMaterial => m }), hero.id);
    const coat = template.getObjectByName('mantle_leather');
    const plates = template.getObjectByName('mantle_dark_steel');
    assert.ok(isSkin(coat) && isSkin(plates));
    for (const piece of [coat, plates]) {
      const indices = piece.geometry.getAttribute('skinIndex');
      assert.ok(indices.array instanceof Float32Array);
      assert.ok(indices.array.every((index: number): boolean => Number.isInteger(index) && index >= 0 && index < skeleton.bones.length));
    }
    const light: BufferGeometry = physique?.source(plates) ?? plates.geometry;
    const pattern: BufferGeometry = physique?.source(coat) ?? coat.geometry;
    if (physique !== null) {
      assert.notEqual(coat.geometry, pattern);
      const positions = coat.geometry.getAttribute('position');
      const original = positions.array.slice();
      physique.set({ ...DEFAULT_PROPORTIONS, shoulders: PROPORTION_LIMIT, waist: PROPORTION_LIMIT });
      assert.ok(positions.array.some((x: number, i: number): boolean => original[i] !== x));
      assert.equal(coat.geometry.morphAttributes['position'], pattern.morphAttributes['position']);
      const uniform = must(CONTENT.wearables.get('mage_militia_tunic'), 'uniform');
      mantle.equip('cloth', uniform);
      assert.ok((plates.geometry.index?.count ?? 0) < (light.index?.count ?? 0));
      const mini = must(CONTENT.wearables.get('mage_citadel_plate'), 'mini');
      assert.equal(mini.skirtCut, 'mini');
      mantle.equip('cloth', mini);
      assert.equal(physique.source(plates), light);
    }
    const chest = must(CONTENT.wearables.get(def.frame === 'mage' ? 'mage_blackened_plate' : 'blackened_plate'), hero.id);
    mantle.equip('plate', chest);
    const heavy: BufferGeometry = plates.geometry;
    assert.ok((heavy.index?.count ?? 0) > (light.index?.count ?? 0));
    for (const mesh of [coat, plates]) {
      assert.equal(mesh.skeleton, skeleton);
      assert.ok(mesh.castShadow);
      const geometry: BufferGeometry = mesh.geometry;
      const joints = geometry.getAttribute('skinIndex');
      const weights = geometry.getAttribute('skinWeight');
      assert.equal(joints.count, geometry.getAttribute('uv').count);
      for (let i: number = 0; i < joints.count; i++) {
        assert.ok(joints.getX(i) < names.length && joints.getY(i) < names.length);
        assert.ok(Math.abs(weights.getX(i) + weights.getY(i) - 1) < 0.00001);
      }
    }
    const motion: number[] = must(coat.morphTargetInfluences, hero.id);
    for (let i: number = 0; i < 6; i++) mantle.step(1 / 60, 5, 0.01, false, true);
    assert.ok((motion[0] ?? 0) > 0 && (motion[1] ?? 0) > 0);
    mantle.step(0, 0, null, true);
    assert.deepEqual(motion, def.frame === 'mage' ? [0, 0, 0] : [0, 0]);
    mantle.equip('cloth', chest);
    assert.equal(physique?.source(plates) ?? plates.geometry, light);
    mantle.dispose();
    assert.equal(coat.geometry, pattern);
    assert.equal(plates.geometry, light);
    assert.deepEqual(template.children, [anchor]);
  });
}
