import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Mesh, Scene } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import type { ProjectileState } from '../../sim/world/types.ts';
import type { EffectKit } from './effect-kit.ts';
import { createEffectKit, KIT_BUDGETS } from './effect-kit.ts';
import { createGhostWaves } from './ghost-wave.ts';
import type { ParticleSystem } from './particles.ts';
import { createProjectileViews } from './projectile-views.ts';

const QUIET: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };

void test('a firebolt is one camera-facing flame with a tail, and a thrown rock is a solid body with a faint streak', (): void => {
  const skill: SkillDef | undefined = loadContent().skills.get('imp_firebolt');
  assert.ok(skill !== undefined);
  const scene: Scene = new Scene();
  const kit: EffectKit = createEffectKit(scene, QUIET, (): void => {}, () => KIT_BUDGETS.desktop);
  const views = createProjectileViews({
    scene,
    kit,
    waves: createGhostWaves({ parent: scene, spray: (): void => {} }),
    spray: (): void => {},
    ring: (): void => {},
    flashLight: (): void => {},
    colorOf: (hex: string): Color => new Color(hex),
    tintOf: (): null => null,
    landed: (): void => {},
    still: (): boolean => false,
  });
  const baseCount: number = scene.children.length;
  const shot: ProjectileState = {
    id: 42,
    ownerId: 2,
    from: { x: 0, z: 0 },
    team: 'monster',
    faction: null,
    skill,
    damageMin: 1,
    damageMax: 2,
    damagePercent: 1,
    critChance: 0,
    critMultiplier: 1.5,
    pos: { x: 0, z: 0 },
    direction: { x: 1, z: 0 },
    distanceLeft: 14,
    pierceLeft: 0,
    hitIds: [], echo: false,
  };
  views.spawn(shot);
  assert.equal(scene.children.length, baseCount + 1);
  const spawned = scene.children[scene.children.length - 1];
  assert.ok(spawned !== undefined);
  assert.equal(spawned.children.length, 1);
  const rock: SkillDef | undefined = loadContent().skills.get('thrower_stone');
  assert.ok(rock !== undefined);
  views.spawn({ ...shot, id: 43, skill: rock });
  const thrown = scene.children[scene.children.length - 1];
  assert.ok(thrown !== undefined);
  assert.equal(thrown.children.length, 2);
  assert.ok(thrown.children.every((part): boolean => part instanceof Mesh));
  views.clear();
  assert.equal(scene.children.length, baseCount);
});
