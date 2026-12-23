import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { AnimationClip, BoxGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { createActorView, type ActorView } from './actor-view.ts';
import { instantiateRig, type LoadedRig } from './character-loader.ts';
import { createGhostUniforms } from './ghost-material.ts';
import { ECHO, fadeEcho, showBody, type EchoLook } from './monster-body.ts';

const content: Content = loadContent();
const def: RigDef = must(content.rigs.get(content.player.hero.rig), 'hero rig');

function echo(): EchoLook {
  const tint: Color = new Color('#9fc4ff');
  return { ghost: createGhostUniforms(tint, ECHO.mix), from: tint, to: tint };
}

function body(look: EchoLook): { readonly view: ActorView; readonly opacity: () => number } {
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: new Color('#888888') })));
  const clip: AnimationClip = new AnimationClip('idle', 1, []);
  const loaded: LoadedRig = { def, template, clips: { idle: clip, run: clip, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const view: ActorView = createActorView(instantiateRig(loaded, { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() }, { tint: '#ffffff', glow: '#ffffff', ghost: look.ghost, feather: false }), 1, 0);
  return {
    view,
    opacity(): number {
      const found: number[] = [];
      view.rig.model.traverse((object: Object3D): void => {
        if (object instanceof Mesh && object.material instanceof MeshStandardMaterial) found.push(object.material.opacity);
      });
      return must(found[0], 'opacity');
    },
  };
}

void test('a storm echo that leaves while its body is being swapped burns away once, and is not faded on top', (): void => {
  const look: EchoLook = echo();
  const { view, opacity } = body(look);
  look.ghost.storm.state.value.x = 1;
  fadeEcho(view, look.ghost, 0.5);
  assert.ok(Math.abs(opacity() - ECHO.opacity) < 1e-9);
  showBody(view, look, 1, 0.5);
  assert.ok(Math.abs(opacity() - ECHO.opacity) < 1e-9);
  showBody(view, look, 0.25, 0.5);
  assert.ok(Math.abs(opacity() - ECHO.opacity * 0.25) < 1e-9);
});

void test('a calm ghost still thins as it leaves, during a swap and outside one', (): void => {
  const look: EchoLook = echo();
  const { view, opacity } = body(look);
  fadeEcho(view, look.ghost, 0.5);
  assert.ok(Math.abs(opacity() - ECHO.opacity * 0.5) < 1e-9);
  showBody(view, look, 1, 0.5);
  assert.ok(Math.abs(opacity() - ECHO.opacity * 0.5) < 1e-9);
});
