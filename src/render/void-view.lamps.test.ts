import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { Object3D } from 'three';
import { Group, PointLight, Scene } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { configureRenderBudget, QUALITY_TIERS } from '../mobile/quality.ts';
import { PRESETS } from '../settings/settings.ts';
import { lightCensus } from './light-census.ts';
import { createMistLamps } from './mist-lamps.ts';
import { buildVoidView } from './void-view.ts';
import type { ViewFocus, ZoneView } from './zone-view.ts';
import { showLightSlots, takeLightSlots, withLightSlots, zoneLamps } from './zone-light-slots.ts';

const STEP: number = 1 / 60;
const FOCUS: ViewFocus = { look: null, figure: { height: 2, reach: 0.5, span: null }, flash: 0 };

after((): void => configureRenderBudget(QUALITY_TIERS.desktop));

function opening(): World {
  return createWorld(loadContent(), { seed: 1, save: null, opening: true });
}

function mistIn(scene: Scene, world: World): ZoneView {
  const view: ZoneView = buildVoidView(world.zone, 'mobile', null, null, createMistLamps(scene));
  scene.add(view.group);
  return view;
}

function burning(view: ZoneView): PointLight[] {
  const lit: PointLight[] = [];
  view.group.traverse((object: Object3D): void => {
    if (object instanceof PointLight && object.intensity > 0) lit.push(object);
  });
  return lit;
}

function counted(scene: Scene): () => string {
  return (): string => lightCensus(scene);
}

void test('the mist has the lights every other area has on every device and setting, so no shader is built again at its doors', (): void => {
  const world: World = opening();
  for (const tier of Object.values(QUALITY_TIERS)) {
    configureRenderBudget(tier);
    const elsewhere: Scene = new Scene();
    const area: Group = new Group();
    elsewhere.add(area);
    const slots: PointLight[] = takeLightSlots(elsewhere, area, zoneLamps());
    const scene: Scene = new Scene();
    const view: ZoneView = mistIn(scene, world);
    for (const preset of Object.values(PRESETS)) {
      showLightSlots(slots, preset.lights);
      view.setGraphics(preset);
      assert.equal(lightCensus(scene), lightCensus(elsewhere));
      for (const other of Object.values(PRESETS)) assert.equal(view.withLamps(other.lights, counted(scene)), withLightSlots(slots, other.lights, counted(elsewhere)));
    }
    view.dispose();
  }
});

void test('two lamps light the hero who wakes and are out once they stand', (): void => {
  const world: World = opening();
  const view: ZoneView = mistIn(new Scene(), world);
  must(world.wake, 'wake');
  view.update(0, STEP, world, FOCUS);
  assert.equal(burning(view).length, 2);
  world.wake = null;
  view.update(STEP, STEP, world, FOCUS);
  assert.equal(burning(view).length, 0);
  view.dispose();
});

void test('lightning lights the land from where it strikes, as evenly as a far sun', (): void => {
  const world: World = opening();
  world.wake = null;
  world.shore = { at: { x: world.player.pos.x + 10, z: world.player.pos.z }, facing: { x: 1, z: 0 }, returned: false };
  const view: ZoneView = mistIn(new Scene(), world);
  let strike: PointLight | undefined;
  for (let time: number = 0; time < 5 && strike === undefined; time += STEP) {
    view.update(time, STEP, world, FOCUS);
    strike = burning(view)[0];
  }
  const light: PointLight = must(strike, 'lightning');
  assert.equal(light.decay, 0);
  assert.equal(light.distance, 0);
  assert.ok(light.position.y > 0);
  assert.ok(Math.hypot(light.position.x - world.player.pos.x, light.position.z - world.player.pos.z) > 200);
  view.dispose();
});
