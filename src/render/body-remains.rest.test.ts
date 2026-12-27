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

void test('desktop settled non-sinking corpses skip repeated sync and shadow opacity writes until sinking starts', (t: TestContext): void => {
  const previous = renderBudget();
  t.after((): void => configureRenderBudget(previous));
  configureRenderBudget(QUALITY_TIERS.desktop);
  const world: World = arena(5);
  const monster: MonsterState = place(world, 'mended', ARENA_CENTRE);
  monster.alive = false;
  monster.deadTime = 6;
  const view: ActorView = falling(must(world.content.rigs.get(monster.def.rig), 'rig'));
  const sync = t.mock.method(view, 'sync');
  const shade = t.mock.method(view, 'setShadowOpacity');
  const remains: BodyRemains<number> = createBodyRemains((): void => {});
  const floor: BodyPlace = {
    turnRate: 1,
    floorAt: (): number => 0,
    draw(): void {},
    seen: (): boolean => true,
  };
  remains.see(monster);
  assert.ok(remains.lay(monster.id, view, monster.id, true, []));
  for (let frame: number = 0; frame < 30; frame += 1) remains.step(DT, floor);
  assert.ok(view.atRest());
  const callsAtRest: number = sync.mock.callCount();
  assert.ok(callsAtRest > 1 && callsAtRest < 30);
  assert.equal(shade.mock.callCount(), 0);
  remains.step(DT, floor);
  remains.step(DT, floor);
  assert.equal(sync.mock.callCount(), callsAtRest);
  assert.equal(shade.mock.callCount(), 0);
  remains.step(BODY_REST.restSeconds, floor);
  assert.ok(sync.mock.callCount() > callsAtRest);
  assert.ok(shade.mock.callCount() >= 1);
});
