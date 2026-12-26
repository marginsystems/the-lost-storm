import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef, SkillVariant } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import type { CharacterLibrary } from './character-loader.ts';
import { groundDecalsIn } from './ground-decal.ts';
import { createParticles, type OwnedParticles } from './particles.ts';
import { createSkillEffects, type SkillEffects } from './skill-effects.ts';
import { previewAction, rehearse, rehearsalHero, REHEARSAL, type Rehearsal } from './skill-rehearsal.ts';

void test('every skill and alternate form cleans up its own effects without writing to the active fight', (): void => {
  const content: Content = loadContent();
  const world: World = createWorld(content, { seed: 73, save: null });
  const events: number = world.events.length;
  const library: CharacterLibrary = { rigs: new Map(), wearables: new Map(), attachments: new Map() };
  const scene: Scene = new Scene();
  const particles: OwnedParticles = createParticles(scene, (): number => 0);
  const effects: SkillEffects = createSkillEffects(scene, particles, library, world);
  const resting: number = scene.children.length;
  const hero: PlayerState = rehearsalHero(world.player);
  for (const node of content.skillTree) {
    const forms: string[] = node.variants.map((form: SkillVariant): string => form.becomes);
    if (node.unlock !== null) forms.push(node.unlock);
    for (const id of forms) {
      const skill: SkillDef = must(content.skills.get(id), id);
      const plan: Rehearsal = rehearse(skill);
      const dt: number = REHEARSAL.step;
      for (let time: number = -REHEARSAL.start; time < plan.cycle; time += dt) {
        hero.action = previewAction(plan, hero, time, 1, dt);
        effects.step(plan, hero, time - dt, time, dt);
        particles.update(dt);
        assert.equal(groundDecalsIn(scene).length, 0, id);
      }
      effects.clear();
      assert.equal(scene.children.length, resting, id);
      assert.equal(world.events.length, events, id);
    }
  }
  effects.dispose();
  particles.dispose();
  assert.equal(scene.children.length, 0);
});
