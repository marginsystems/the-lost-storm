import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_APPEARANCE, type HeroAppearance } from '../../sim/appearance.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import { zoneCharacterNeeds, type CharacterNeeds } from '../../sim/wear.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { createHeroSelection, type HeroSelection } from './hero-selection.ts';
import type { LobbyLook } from './lobby-body.ts';

interface Load {
  readonly rig: string;
  readonly done: () => void;
  readonly fail: (reason: Error) => void;
}

interface Probe {
  readonly selection: HeroSelection;
  readonly loads: Load[];
  readonly rigs: () => string[];
  readonly warmed: string[];
}

const content: Content = loadContent();
const MAN_RIG: string = heroRig(content, 'man');

function turns(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
}

function probe(): Probe {
  const world: World = createWorld(content, { now: 0, seed: 1, save: null, hero: 'man' });
  const loads: Load[] = [];
  const warmed: string[] = [];
  const heroRigs: ReadonlySet<string> = new Set<string>([MAN_RIG, MAGE_RIG]);
  return {
    loads,
    warmed,
    rigs: (): string[] => loads.map((load: Load): string => load.rig),
    selection: createHeroSelection({
      content, chosen: 'man',
      standing: (): PlayerState => world.player,
      entered: (): boolean => false,
      keep: (): void => undefined,
      send: (): void => undefined,
      restage: (): void => undefined,
      ahead: (look: LobbyLook): void => void warmed.push(look.rig),
      settled: (): Promise<void> => Promise.resolve(),
      needs: (id: string, appearance?: HeroAppearance): CharacterNeeds => zoneCharacterNeeds(content, world.zone, world.player.equipped, id, null, appearance),
      load: (needs: CharacterNeeds): Promise<void> =>
        new Promise<void>((resolve: () => void, reject: (reason: Error) => void): void => {
          loads.push({ rig: [...needs.rigs].find((rig: string): boolean => heroRigs.has(rig)) ?? '', done: resolve, fail: reject });
        }),
    }),
  };
}

void test('opening the creator loads the body it shows and then the other one, before either is picked', async (): Promise<void> => {
  const { selection, loads, rigs } = probe();
  void selection.creator.preview({ frame: 'man', appearance: DEFAULT_APPEARANCE });
  await turns();
  assert.deepEqual(rigs(), [MAN_RIG]);
  loads[0]?.done();
  await turns();
  assert.deepEqual(rigs(), [MAN_RIG, MAGE_RIG]);
});

void test('both bodies are already on their way while the player types a name, and the creator joins those loads', async (): Promise<void> => {
  const { selection, loads, rigs } = probe();
  selection.creator.expect();
  await turns();
  assert.deepEqual(rigs(), [MAN_RIG]);
  loads[0]?.done();
  await turns();
  assert.deepEqual(rigs(), [MAN_RIG, MAGE_RIG]);
  void selection.creator.preview({ frame: 'woman', appearance: DEFAULT_APPEARANCE });
  await turns();
  assert.deepEqual(rigs(), [MAN_RIG, MAGE_RIG]);
});

void test('once the other body has loaded, its shaders are prepared ahead of the pick, and only once', async (): Promise<void> => {
  const { selection, loads, warmed } = probe();
  void selection.creator.preview({ frame: 'man', appearance: DEFAULT_APPEARANCE });
  loads[0]?.done();
  await turns();
  assert.deepEqual(warmed, []);
  loads[1]?.done();
  await turns();
  void selection.creator.preview({ frame: 'man', appearance: { ...DEFAULT_APPEARANCE, skinTone: 2 } });
  await turns();
  assert.deepEqual(warmed, [MAGE_RIG]);
});

void test('changing a colour or a slider asks for nothing more, and picking the Mage while she loads joins that load', async (): Promise<void> => {
  const { selection, loads, rigs } = probe();
  void selection.creator.preview({ frame: 'man', appearance: DEFAULT_APPEARANCE });
  loads[0]?.done();
  await turns();
  void selection.creator.preview({ frame: 'man', appearance: { ...DEFAULT_APPEARANCE, skinTone: 2 } });
  void selection.pick.preview('woman');
  void selection.creator.preview({ frame: 'woman', appearance: DEFAULT_APPEARANCE });
  await turns();
  assert.deepEqual(rigs(), [MAN_RIG, MAGE_RIG]);
});

void test('a load that fails ahead of time is asked for again at the next change', async (): Promise<void> => {
  const { selection, loads, rigs } = probe();
  void selection.creator.preview({ frame: 'man', appearance: DEFAULT_APPEARANCE });
  loads[0]?.done();
  await turns();
  loads[1]?.fail(new Error('offline'));
  await turns();
  void selection.creator.preview({ frame: 'man', appearance: { ...DEFAULT_APPEARANCE, skinTone: 2 } });
  loads[2]?.done();
  await turns();
  assert.deepEqual(rigs(), [MAN_RIG, MAGE_RIG, MAN_RIG, MAGE_RIG]);
});
