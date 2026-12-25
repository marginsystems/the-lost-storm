import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, InstancedBufferGeometry, Mesh, PerspectiveCamera, Scene, ShaderMaterial, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { offenceOf } from '../../sim/world/combat.ts';
import type { World } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import type { Effects } from './effects.ts';
import { createEffects } from './effects.ts';
import { EMBER_VERTEX } from './fire-embers.ts';
import { createIsoCamera } from './iso-camera.ts';
import type { BurstOptions } from './particles.ts';

const content: Content = loadContent();
const STEP: number = 1 / 60;

interface Stage {
  readonly effects: Effects;
  readonly dots: BurstOptions[];
  readonly world: World;
  readonly flying: () => number;
}

function stage(detail: number = 1): Stage {
  const scene: Scene = new Scene();
  const dots: BurstOptions[] = [];
  const particles = { burst: (burst: BurstOptions): void => void dots.push({ ...burst }), setDensity: (): void => undefined, update: (): void => undefined, clear: (): void => undefined };
  const effects: Effects = createEffects(scene, particles, createIsoCamera(new PerspectiveCamera(), { width: 1720, height: 1000 }, (): boolean => false), (): void => undefined, (): boolean => false, (): boolean => false, (): number => detail);
  const flying = (): number => {
    let count: number = 0;
    for (const child of scene.children) {
      if (!(child instanceof Mesh) || !child.visible || !(child.material instanceof ShaderMaterial) || child.material.vertexShader !== EMBER_VERTEX) continue;
      if (child.geometry instanceof InstancedBufferGeometry && child.geometry.getAttribute('iFrom').count > 1) count += child.geometry.instanceCount;
    }
    return count;
  };
  return { effects, dots, world: worldIn(content, 'hall_of_time', 1), flying };
}

function burn(at: Stage, seconds: number): void {
  for (let frame: number = 0; frame < Math.round(seconds / STEP); frame += 1) at.effects.update(STEP, at.world);
}

void test('a brazier sends up embers and no round dots', (): void => {
  const at: Stage = stage();
  const { x, z } = at.world.player.pos;
  at.effects.setTorches([{ point: new Vector3(x + 2, 1.26, z), color: new Color('#ffae60'), kind: 'brazier', scale: 0.92, coal: 0.34, bedDrop: -0.02 }]);
  burn(at, 1.5);
  assert.ok(at.flying() >= 2);
  assert.deepEqual(at.dots, []);
});

void test('a burning hero sheds embers and no round dots', (): void => {
  const at: Stage = stage();
  const { player } = at.world;
  const skill = must(content.skills.get('fire_burst'), 'fire_burst');
  assert.equal(at.flying(), 0);
  player.burn = { source: skill.id, skill, offence: offenceOf(player), perTick: 1, tickLeft: 1, ticksLeft: 20 };
  burn(at, 1.5);
  assert.ok(at.flying() >= 2);
  assert.deepEqual(at.dots, []);
});

void test('with the effects setting at nothing no fire throws an ember', (): void => {
  const at: Stage = stage(0);
  const { x, z } = at.world.player.pos;
  at.effects.setTorches([{ point: new Vector3(x, 1.26, z), color: new Color('#ffae60'), kind: 'hearth', scale: 1, coal: 0.34, bedDrop: 0 }]);
  burn(at, 2);
  assert.equal(at.flying(), 0);
});

void test('leaving a zone takes its embers with it', (): void => {
  const at: Stage = stage();
  const { x, z } = at.world.player.pos;
  at.effects.setTorches([{ point: new Vector3(x, 1.26, z), color: new Color('#ffae60'), kind: 'hearth', scale: 1, coal: 0.34, bedDrop: 0 }]);
  burn(at, 1);
  assert.ok(at.flying() > 0);
  at.effects.clear();
  assert.equal(at.flying(), 0);
});
