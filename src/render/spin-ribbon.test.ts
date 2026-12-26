import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { heldBlade, type BladeRig } from './blade-sampler.ts';
import { BLADE_TRAIL } from './blade-trail.ts';
import { createHeldPiece } from './held-piece.ts';
import { createSpinRibbon, type SpinRibbon } from './spin-ribbon.ts';

const content: Content = loadContent();
const COLOR: string = '#d6ecff';
const DT: number = 1 / 60;

for (const hero of content.player.heroes.slice(0, 2)) {
  void test(`${hero.name}'s turning edge follows the held blade and fades on release`, (): void => {
    const scene: Group = new Group();
    const def = must(content.rigs.get(hero.rig), 'hero');
    const root: Group = new Group();
    const hand: Bone = new Bone();
    const socket = must(def.sockets['hand_r'], 'socket');
    hand.name = socket.bone;
    hand.position.set(0.6, 1, 0);
    root.add(hand);
    const { holder } = createHeldPiece(socket, 'millwheel', true);
    const steel: Mesh = new Mesh(new BoxGeometry(0.1, 1, 0.02));
    steel.position.y = 0.5;
    holder.add(steel);
    hand.add(holder);
    const held: Group[] = [holder];
    const rig: BladeRig = { root, model: root, def, inHands: (): Group[] => held };
    const ribbon: SpinRibbon = createSpinRibbon(scene, rig);
    const strip = must(scene.children[0], 'ribbon');
    assert.ok(strip instanceof Mesh);
    const swing = (): void => {
      for (let frame: number = 0; frame < 24; frame += 1) {
        root.rotation.y += 0.2;
        root.position.x += 0.03;
        ribbon.step(DT, true, COLOR);
      }
      assert.ok(strip.visible);
    };
    swing();
    const blade = must(heldBlade(rig), 'held blade');
    const tip = blade.tip.clone().applyMatrix4(holder.matrixWorld);
    const geometry: unknown = strip.geometry;
    assert.ok(geometry instanceof BufferGeometry);
    const positions: unknown = geometry.getAttribute('position');
    assert.ok(positions instanceof BufferAttribute);
    const start: Vector3 = new Vector3().fromBufferAttribute(positions, positions.count - BLADE_TRAIL.rows);
    const edge: Vector3 = new Vector3().fromBufferAttribute(positions, positions.count - 1);
    assert.ok(start.lerp(edge, (1 - BLADE_TRAIL.inner) / (BLADE_TRAIL.outer - BLADE_TRAIL.inner)).distanceTo(tip) < 1e-5);
    root.position.x += 12;
    ribbon.step(DT, true, COLOR);
    assert.equal(strip.visible, false);
    swing();
    ribbon.step(DT, false, COLOR);
    assert.equal(strip.visible, true);
    ribbon.step(0.25, false, COLOR);
    assert.equal(strip.visible, false);
    swing();
    held.pop();
    ribbon.step(DT, true, COLOR);
    assert.equal(strip.visible, false);
    ribbon.dispose();
    assert.equal(scene.children.length, 0);
  });
}
