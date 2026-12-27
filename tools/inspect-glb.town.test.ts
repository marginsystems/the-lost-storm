import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NodeIO, type Accessor, type Document, type Material, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Box3, Vector3 } from 'three';
import { loadContent } from '../sim/content/content.ts';
import type { Content, PropDef, SurfaceDef } from '../sim/content/types.ts';
import { fixtureLights } from '../src/render/street-fixtures.ts';
import { must } from '../test/support.ts';

async function inspectTownModel(content: Content, prop: PropDef): Promise<ReadonlyMap<string, Accessor>> {
  await MeshoptDecoder.ready;
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const document: Document = await io.read(`public/${prop.model}`);
  const positions: Map<string, Accessor> = new Map<string, Accessor>();
  let height: number = 0;
  for (const mesh of document.getRoot().listMeshes()) {
    const part: Primitive = must(mesh.listPrimitives()[0], prop.id);
    const material: Material = must(part.getMaterial(), prop.id);
    const name: string = material.getName();
    const points: Accessor = must(part.getAttribute('POSITION'), name);
    assert.equal(mesh.listPrimitives().length, 1);
    assert.ok(!positions.has(name), `${prop.id} splits ${name} across multiple draw calls`);
    positions.set(name, points);
    height = Math.max(height, must(points.getMax([0, 0, 0])[1], prop.id));
    if (name === 'amber') {
      assert.equal(prop.surfaces[name], undefined);
      const [red, green, blue] = material.getEmissiveFactor();
      assert.ok(red > green && green > blue && blue > 0);
    } else {
      const surface: SurfaceDef = must(content.surfaces.get(must(prop.surfaces[name], name)), name);
      assert.ok(surface.normal !== null, name);
      assert.ok(surface.orm !== null, name);
    }
  }
  assert.ok(Math.abs(height * prop.scale - prop.height) < 0.05, `${prop.id} must match its navigation height`);
  return positions;
}

void test('both houses keep their projecting windows and the street light sources sit outside the glass', async (): Promise<void> => {
  const content: Content = loadContent();
  await Promise.all(['house_a', 'house_b'].map(async (id: string): Promise<void> => {
    const house: PropDef = must(content.props.get(id), id);
    const rim: PropDef = must(content.props.get(`${id}_rim`), id);
    assert.equal(rim.model, house.model);
    assert.deepEqual(rim.surfaces, house.surfaces);
    const parts = await inspectTownModel(content, house);
    const glass: Accessor = must(parts.get('amber'), id);
    const roof: Accessor = must(parts.get('roof'), id);
    assert.ok(must(glass.getMax([0, 0, 0])[1], id) > must(roof.getMin([0, 0, 0])[1], id));
    const lights = fixtureLights({ model: house.model, x: 0, y: 0, z: 0, scale: 1, yaw: 0 });
    assert.ok(lights.length >= 4);
    for (const light of lights) {
      let nearest: number = Infinity;
      for (let i: number = 0; i < glass.getCount(); i++) {
        const [x = Infinity, y = Infinity, z = Infinity] = glass.getElement(i, [0, 0, 0]);
        if (Math.abs(y - light.y) < 1) nearest = Math.min(nearest, Math.hypot(light.x - x, light.z - z));
      }
      assert.ok(nearest > 0.35 && nearest < 0.7, `${id} window offset at ${light.x}, ${light.z}`);
    }
  }));
});

void test('the Hideout lantern preserves its collision outline and centres its glass on the flame', async (): Promise<void> => {
  const content: Content = loadContent();
  const post: PropDef = must(content.props.get('post_lantern_lit_wide'), 'wide lantern');
  assert.equal(post.footprint, 'wide/models/world/post_lantern_lit.glb');
  assert.equal(post.footprints.length, 2);
  assert.notEqual(post.model, content.props.get('post_lantern_lit')?.model);
  assert.ok(post.light !== null && post.light.form === 'flame');
  const parts = await inspectTownModel(content, post);
  const glass: Accessor = must(parts.get('amber'), post.id);
  const bounds: Box3 = new Box3(new Vector3().fromArray(glass.getMin([])), new Vector3().fromArray(glass.getMax([])));
  assert.ok(bounds.getCenter(new Vector3()).distanceTo(new Vector3(0, post.light.height, post.light.reach)) < 0.01);
});

void test('the carved pillar and both great lamps retain ironwork and only the lit lamp emits', async (): Promise<void> => {
  const content: Content = loadContent();
  await Promise.all(['castle_pillar', 'great_lamp', 'great_lamp_lit'].map(async (id: string): Promise<void> => {
    const parts = await inspectTownModel(content, must(content.props.get(id), id));
    assert.ok(parts.has('iron'));
    assert.equal(parts.has('amber'), id === 'great_lamp_lit');
  }));
});
