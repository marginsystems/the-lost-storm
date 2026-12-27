import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef, SkillVariant } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import type { CharacterLibrary } from './character-loader.ts';
import { groundDecalsIn } from './ground-decal.ts';
import { createParticles, type OwnedParticles } from './particles.ts';
import { createSkillEffects, type SkillEffects } from './skill-effects.ts';
import { createSkillEncounter, type SkillEncounter } from '../../sim/world/skill-encounter.ts';
import { REHEARSAL } from './skill-rehearsal.ts';

void test('every skill and alternate form cleans up its own effects without writing to the active fight', (): void => {
  const content: Content = loadContent();
  const world: World = createWorld(content, { seed: 73, save: null });
  const events: number = world.events.length;
  const library: CharacterLibrary = { rigs: new Map(), wearables: new Map(), attachments: new Map() };
  const scene: Scene = new Scene();
  const particles: OwnedParticles = createParticles(scene, (): number => 0);
  const effects: SkillEffects = createSkillEffects(scene, particles, library, content);
  const resting: number = scene.children.length;
  for (const node of content.skillTree) {
    const forms: string[] = node.variants.map((form: SkillVariant): string => form.becomes);
    if (node.unlock !== null) forms.push(node.unlock);
    for (const id of forms) {
      const skill: SkillDef = must(content.skills.get(id), id);
      const encounter: SkillEncounter = createSkillEncounter(content, world.player, skill, { targets: 'group' });
      const dt: number = REHEARSAL.step;
      while (encounter.elapsed < encounter.plan.cycle) {
        encounter.step(dt);
        effects.step(encounter, dt);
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
