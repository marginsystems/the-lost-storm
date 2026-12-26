import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { AnimationClip, Group } from 'three';
import type { RigDef } from '../../sim/content/types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { arena, ARENA_CENTRE, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { configureRenderBudget, QUALITY_TIERS, renderBudget } from '../mobile/quality.ts';
import { createActorView, type ActorView } from './actor-view.ts';
import { createBodyRemains, type BodyPlace, type BodyRemains } from './body-remains.ts';
import { BODY_REST } from './body-rest.ts';
import { instantiateRig, type CharacterLibrary, type LoadedRig } from './character-loader.ts';

const DT: number = 1 / 30;

function falling(def: RigDef): ActorView {
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const death: AnimationClip = new AnimationClip('death', 0.5, []);
  const loaded: LoadedRig = { def, template: new Group(), clips: { idle, run: idle, gaits: [], hit: [], death: [death], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables: new Map() };
  const view: ActorView = createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, 0);
  view.die();
  return view;
}

void test('a phone lets a fall finish, skips repeated poses at rest and resumes the sink on schedule', (t: TestContext): void => {
  const previous = renderBudget();
  t.after((): void => configureRenderBudget(previous));
  configureRenderBudget(QUALITY_TIERS.mobile);
  const world: World = arena(5);
  const monster: MonsterState = place(world, 'mended', ARENA_CENTRE);
  monster.alive = false;
  monster.deadTime = 6;
  const view: ActorView = falling(must(world.content.rigs.get(monster.def.rig), 'rig'));
  const sync = t.mock.method(view, 'sync');
  const buried: number[] = [];
  const remains: BodyRemains<number> = createBodyRemains((id: number): void => { buried.push(id); });
  let ground: number = 0;
  let visible: boolean = true;
  const floor: BodyPlace = {
    turnRate: 1,
    floorAt: (): number => ground,
    draw(body: ActorView): void { body.rig.root.visible = visible; },
    seen: (): boolean => visible,
  };
  remains.see(monster);
  assert.ok(remains.lay(monster.id, view, monster.id, true, []));
  for (let frame: number = 0; frame < 30; frame++) remains.step(DT, floor);
  assert.ok(view.atRest());
  const calls: number = sync.mock.callCount();
  assert.ok(calls > 1 && calls < 30);
  visible = false;
  remains.step(DT, floor);
  assert.equal(view.rig.root.visible, false);
  visible = true;
  remains.step(DT, floor);
  assert.equal(view.rig.root.visible, true);
  assert.equal(sync.mock.callCount(), calls);
  ground = 2;
  remains.step(DT, floor);
  assert.equal(view.rig.root.position.y, ground);
  remains.step(BODY_REST.restSeconds, floor);
  assert.ok(view.rig.root.position.y < ground);
  assert.deepEqual(buried, []);
  remains.step(BODY_REST.sinkSeconds, floor);
  assert.deepEqual(buried, [monster.id]);
  view.revive();
  assert.equal(view.atRest(), false);
});
