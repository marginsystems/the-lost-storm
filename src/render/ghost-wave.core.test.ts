import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Color, Group, Mesh, Scene, ShaderMaterial } from 'three';
import type { VfxWave } from '../../sim/content/vfx-types.ts';
import type { GhostWaves } from './ghost-wave.ts';
import { coreTone, createGhostWaves, GHOST_WAVE } from './ghost-wave.ts';
import { GROUND_LIGHT, groundLightExtent, groundLightMaterial } from './ground-light.ts';

const VIOLET: Color = new Color('#a58cf0');
const LOOK: VfxWave = { halfWidth: 1.3, depth: 1.6, mist: 0, swell: [1, 1], ripples: [{ delay: 0.5, strength: 0.4 }], quiet: 5 };

interface Drawn {
  readonly color: Color;
  readonly z: number;
  readonly arc: number;
  readonly taper: number;
  readonly width: number;
  readonly strength: number;
}

function numberOf(material: ShaderMaterial, name: string): number {
  return Number(material.uniforms[name]?.value);
}

function drawnIn(group: Object3D | undefined): Drawn[] {
  assert.ok(group instanceof Group);
  return group.children.flatMap((child: Object3D): Drawn[] => {
    if (!(child instanceof Mesh) || !(child.material instanceof ShaderMaterial)) return [];
    const material: ShaderMaterial = child.material;
    const color: unknown = material.uniforms['uColor']?.value;
    assert.ok(color instanceof Color);
    return [{ color, z: child.position.z, arc: numberOf(material, 'uArc'), taper: numberOf(material, 'uTaper'), width: numberOf(material, 'uWidth'), strength: numberOf(material, 'uStrength') }];
  });
}

function thrown(): { readonly scene: Scene; readonly waves: GhostWaves } {
  const scene: Scene = new Scene();
  const waves: GhostWaves = createGhostWaves({ parent: scene, spray: (): void => {} });
  waves.launch(1, 7, { x: 0, z: 0 }, { x: 0, z: 1 }, LOOK, VIOLET, 10, 12, null);
  return { scene, waves };
}

void test('a wave carries a thin pale core just ahead of its front, on a shorter arc that comes to a finer point', (): void => {
  const { scene, waves } = thrown();
  waves.carry(1, { x: 0, z: 3 });
  waves.update(GHOST_WAVE.rise * 2, () => null);
  const [, front, core] = drawnIn(scene.children[0]);
  assert.ok(front !== undefined && core !== undefined);
  assert.ok(core.z > front.z);
  assert.ok(core.arc < front.arc);
  assert.ok(core.width < front.width / 4);
  assert.ok(core.taper > front.taper && front.taper > 0);
  assert.ok(core.color.equals(coreTone(VIOLET)));
  assert.ok(Math.min(core.color.r, core.color.g, core.color.b) > Math.min(VIOLET.r, VIOLET.g, VIOLET.b));
  assert.ok(core.strength > front.strength);
});

void test('the core eases in with the wave and is gone with it', (): void => {
  const { scene, waves } = thrown();
  waves.update(0, () => null);
  assert.equal(drawnIn(scene.children[0])[2]?.strength, 0);
  waves.update(GHOST_WAVE.rise / 2, () => null);
  const early: number = drawnIn(scene.children[0])[2]?.strength ?? 0;
  waves.update(GHOST_WAVE.rise, () => null);
  const full: number = drawnIn(scene.children[0])[2]?.strength ?? 0;
  assert.ok(early > 0 && early < full);
  waves.clear();
  assert.equal(scene.children.length, 0);
});

void test('an echo has the pointed ends, a thinner band and no core, so it stays the fainter one', (): void => {
  const { scene } = thrown();
  const echo: Drawn[] = drawnIn(scene.children[1]);
  assert.equal(echo.length, 2);
  assert.ok(echo.every((one: Drawn): boolean => one.taper === GHOST_WAVE.taper));
  assert.equal(echo[1]?.width, LOOK.depth * GHOST_WAVE.echoBand);
  assert.equal(drawnIn(scene.children[0])[1]?.width, LOOK.depth * GHOST_WAVE.band);
});

void test('only a light that asks to be fine is drawn thinner than the usual least width', (): void => {
  const form = { kind: 'round', radius: 1, inner: 0, arc: 1 } as const;
  const hair = { fill: 0, band: 1, width: 0.01, wobble: 0 };
  assert.equal(groundLightExtent(form, hair), 1 + GROUND_LIGHT.minWidth * GROUND_LIGHT.reachWidths);
  assert.equal(groundLightExtent(form, { ...hair, fine: true }), 1 + GROUND_LIGHT.fineWidth * GROUND_LIGHT.reachWidths);
});

void test('a ground light that asks for no taper keeps its whole arc', (): void => {
  const material: ShaderMaterial = groundLightMaterial(VIOLET, { kind: 'round', radius: 2, inner: 0, arc: 1 }, { fill: 0, band: 1, width: 0.2, wobble: 0.1 }, 'light');
  assert.equal(numberOf(material, 'uTaper'), 0);
  assert.match(material.fragmentShader, /ends = uTaper > 0\.0 \? .* : 1\.0;/);
  material.dispose();
});
