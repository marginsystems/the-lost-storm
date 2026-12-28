import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Group } from 'three';
import { Color, Mesh, ShaderMaterial, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { CueKit } from './ability-cues.ts';
import { createAbilityCues } from './ability-cues.ts';
import { CAST_GATHER } from './cast-gather.ts';

interface Band {
  readonly mesh: Mesh;
  readonly material: ShaderMaterial;
  readonly pose: (t: number) => void;
}

const AIM = { x: 0.6, z: -0.8 } as const;
const skills: ReadonlyMap<string, SkillDef> = loadContent().skills;

function windup(id: string): Band[] {
  const skill: SkillDef = must(skills.get(id), id);
  const bands: Band[] = [];
  const kit: CueKit = {
    add(object: Mesh | Group, duration: number, pose: (t: number) => void, owner: number | null): void {
      assert.equal(owner, 1);
      assert.equal(duration, skill.windup);
      assert.ok(object instanceof Mesh && object.material instanceof ShaderMaterial);
      const material: ShaderMaterial = object.material;
      if (material.uniforms['uBand']?.value === 1) bands.push({ mesh: object, material, pose });
    },
    spray: (): void => undefined,
    sparks: (): void => undefined,
    flashLight: (): void => undefined,
    gather: (): void => undefined,
    ring: (): void => undefined,
    scatter: (): void => undefined,
    density: (): number => 1,
  };
  createAbilityCues(kit).windup(1, { x: 0, z: 0 }, AIM, skill, skill.windup, new Color(skill.vfx.color));
  return bands;
}

void test('Millrace gathers one low front along the aim and clears it for the travelling wave', (): void => {
  const bands: Band[] = windup('millrace');
  assert.equal(bands.length, 2);
  for (const { mesh, material, pose } of bands) {
    const { uniforms } = material;
    assert.equal(uniforms['uArms']?.value, 1);
    assert.equal(uniforms['uFill']?.value, 0);
    assert.ok(Number(uniforms['uArc']?.value) < Math.PI);
    let distance: number = 1;
    for (const t of [0.25, 0.75]) {
      pose(t);
      const facing: Vector3 = new Vector3(0, 1, 0).applyQuaternion(mesh.quaternion);
      assert.ok(facing.distanceTo(new Vector3(AIM.x, 0, AIM.z)) < 1e-6);
      const reach: number = Number(uniforms['uRadius']?.value) * Number(uniforms['uFront']?.value);
      assert.ok(reach > 0 && reach < distance);
      distance = reach;
      assert.ok(Number(uniforms['uStrength']?.value) > 0);
    }
    pose(1);
    assert.equal(uniforms['uStrength']?.value, 0);
  }
});

void test('Thunderclap still winds up around the caster and Ghost Wave still has no ground cue', (): void => {
  const bands: Band[] = windup('thunderclap');
  assert.equal(bands.length, 2);
  for (const { mesh, material, pose } of bands) {
    assert.equal(material.uniforms['uArms']?.value, CAST_GATHER.shape.arms);
    assert.equal(material.uniforms['uRadius']?.value, CAST_GATHER.from);
    pose(0.25);
    const start: number = mesh.rotation.z;
    pose(0.75);
    assert.ok(Math.abs(mesh.rotation.z - start - CAST_GATHER.turn * 0.5) < 1e-6);
  }
  assert.deepEqual(windup('ghost_wave'), []);
});
