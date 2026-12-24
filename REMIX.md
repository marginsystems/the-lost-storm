# Remix The Lost Storm

The Lost Storm is an isometric action RPG: the player wakes in a mist, picks a weapon, fights packs of monsters through four acts, collects gear and grows a skill tree up to level 80. It is built with TypeScript, Three.js and Vite, and almost everything a player meets is a row in a JSON file under `data/`. A remix is the offline solo campaign: the shared Hideout, chat, trading and co-op need a server and are not in it.

## Start here

Node 22.18 or newer. No key, no Blender and no other download is needed. Ignore what `npm ci` says about `npm audit fix`: it would change pinned versions.

```bash
npm ci
npm run dev             # http://localhost:5193/play/
npm run build:gamepix   # type check, content check, then the finished game in dist-gamepix/
```

**Can a remix be hosted on the arcade? Yes, from `dist-gamepix/`**: 99 MB unpacked, 984 files, about 89 MB in the zip the uploader makes (the limit is 150, so about 60 are left for new files), all paths relative, no request to another server. Use only this build. `npm run build:portal` is refused because it holds a `.vtt` file, and `npm run build` makes the whole website. The name comes from another game portal; the build holds nothing of theirs. To publish, follow `https://openwebarcade.com/games/the-lost-storm/remix.md`, with `dist-gamepix` as the build folder.

## Change the numbers

There is no config file: each value lives in the content files below. A dot goes one level down; in a list it picks the row with that `id` or `stat`, so `unfinished_taker.life` is the `life` of the row with the id `unfinished_taker`.

| File | Value | What a player notices | Range (now) |
| --- | --- | --- | --- |
| `data/player.json` | `baseStats.moveSpeed`, `caps.moveSpeed.max` | How fast the hero runs. Raise the cap by the same factor, or faster boots and skills add nothing | 4 to 12 (6.4), cap (8.96) |
| `data/player.json` | `baseStats.maxLife`, `baseStats.lifeRegen` | How much the hero survives | 50 to 500 (100), 0 to 20 (1.5) |
| `data/player.json` | `xp.base` | Experience for the first level; lower is faster | 40 to 300 (135) |
| `data/monsters.json` | `unfinished_taker.life`, `unfinished_taker.damageMin`, `unfinished_taker.damageMax` | How tough and how dangerous one monster is | 10 to 200 (40), 1 to 30 (5, 8) |
| `data/monsters.json` | `unfinished_taker.moveSpeed`, `unfinished_taker.scale`, `unfinished_taker.aggroRadius` | Its speed, its size, how far off it notices the hero | 2 to 9 (5.6), 0.5 to 3 (1), 4 to 16 (11) |
| `data/world.json` | `scaling.lifePerLevel`, `scaling.damagePerLevel` | How much harder monsters get with each level | 0.1 to 0.6 (0.3, 0.28) |
| `data/pack-ranks.json` | `ranks.magic.chance.base`, `ranks.rare.chance.base` | How often a pack is blue or gold | 0 to 0.5 (0.02, 0.06) |
| `data/skills.json` | `cleave.delivery.reach`, `cleave.delivery.arcDegrees`, `cleave.damage.weaponPercent`, `cleave.knockback` | The first sword swing: length, width, power, push | 2 to 6 (3), 60 to 360 (135), 0.5 to 4 (1), 0 to 20 (6) |
| `data/skills.json` | `cleave.vfx.color`, `cleave.name` | The colour and name of a skill; every skill has both | hex, short |
| `data/skills.json` | `dodge_roll.cooldown`, `dodge_roll.delivery.distance` | How often and how far the hero rolls | 0.2 to 3 (1.1), 3 to 10 (5.5) |
| `data/flasks.json` | `life_flask.amount`, `life_flask.maxCharges` | What a drink heals, how many there are | 20 to 300 (70), 10 to 100 (30) |
| `data/items.json` | `rarities.common.weight`, `rarities.magic.weight`, `rarities.magic.color` | How often each rarity drops, its colour | 0 to 100 (58, 29) |
| `src/render/iso-camera.ts` | `CAMERA.distance`, `CAMERA.pitchDegrees` | How far off and how steep the view is | 12 to 26 (20), 35 to 65 (45) |

## Change what things are

[docs/content.md](docs/content.md) explains every field. One unit is a metre, y is up, models face +z and stand with their feet at y = 0.

- **Monsters**: a row in `data/monsters.json`. `name` is what the player reads, `rig` is the body, `gear` and `wear` are what it holds and wears, `tint` colours it (one of its faction's `tints` in `data/factions.json`), `skill` is its attack. Giving a monster the `rig` of another is the quickest swap.
- **Bodies**: a row in `data/rigs.json`: `url` is a skinned `.glb` in `public/models/`, `clipFolder` holds one `.glb` for each clip, `scale` sizes it. `clips.actions` needs an entry for the `animation` of every skill its monsters use. `src/render/character-loader.ts` draws it. A new animal is easiest on the skeleton of an old one: `wolf`, `rat`, `bat`, `spider`, `serpent`, `imp`, `golem`. Ignore `private` in a rig: those clips are not in this repository.
- **The hero**: `heroes` in `data/player.json` name the rigs. The first clothes are `startingItems`, and clothes are in `data/wearables.json`.
- **Weapons**: the item is a row under `bases` in `data/items.json`, its `visual` a row in `data/attachments.json`. A model has its grip at the origin and its blade along +y.
- **Shots**: `vfx.body` in a skill (`stone`, `bone`, `needle`, `quarrel`, `thorn`, `comet`, `ember`), drawn in `src/render/shot-bodies.ts`.
- **Props**: a row in `data/props.json` with a `model`; zones place them by id. Run `node tools/prop-footprints.ts` after adding one.
- **Every new model or texture** needs a row in [ASSETS.md](ASSETS.md) with its source and licence. Keep one under 1 MB and 20,000 triangles.
- **Words**: people speak in `data/lines.json`, quests are in `data/quests.json`, the lines of the quest tracker ("Defeat the echoes") in `sim/world/objective.ts`. A text you change shows in English in every language until its entry in `data/locales/` matches; that is fine for a remix.

### Example: turn the zombies into cats

The zombies of this game are the Echoes, the Stilled, the Mended and the skeletons, and later the Storm-Bound and the raiders of the Uncounted Shore. This turns all 39 kinds of them into cats, bosses included, from the first fight on.

1. Save the code below as `tools/build-cat.ts`: ``awk '/^```ts$/{on=1;next} /^```$/{on=0} on' REMIX.md > tools/build-cat.ts``. It builds a cat from simple shapes on the wolf's skeleton, so all of the wolf's animations play. Then it makes a meow and changes the content files: body, names, coats and sound. `CATS` is the list of monsters and their new names, `COATS` their colours. Running it twice does no harm. It also reformats the JSON files, so the diff is long.

```ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { type Accessor, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { type BufferGeometry, CatmullRomCurve3, ConeGeometry, Matrix4, SphereGeometry, TubeGeometry, Vector3 } from 'three';
import { each, type Fields, fields, items, text } from '../sim/content/read.ts';
const BODY = 'models/creatures/cat.glb';
type Three = readonly [number, number, number];
const COATS: readonly string[] = ['#6a686e', '#f0a050', '#f3e6cf', '#b9bcc4'];
const COLOURS: Readonly<Record<string, Three>> = { Fur: [0.62, 0.6, 0.56], Stripe: [0.2, 0.18, 0.17], Chest: [0.9, 0.88, 0.84], Nose: [0.85, 0.3, 0.32], Eyes: [0.35, 0.8, 0.2] };
const CATS: Readonly<Record<string, string>> = {
  unfinished_brute: 'Fat Cat', unfinished_taker: 'Alley Cat', unfinished_thrower: 'Hairball Cat', unfinished_borrower: 'Cat Burglar', unfinished_crier: 'Yowling Cat', unfinished_colossus: 'Giant Cat',
  first_brute: 'Fat Cat', first_thrower: 'Hairball Cat', echo_hexer: 'Witch Cat', echo_healer: 'Purring Cat', echo_shieldbearer: 'Guard Cat', split_thrower: 'Spitting Cat', hall_breaker: 'Hall Cat',
  risen_thrall: 'Risen Cat', bone_sentinel: 'Bony Guard Cat', bone_hurler: 'Bony Cat', grave_hexer: 'Black Cat', ossuary_brute: 'Crypt Cat', charred_thrall: 'Singed Cat',
  still_standing: 'Frozen Cat', still_waking: 'Waking Cat', still_hushed: 'Silent Cat', mist_taken: 'Mist Cat', bell_ringer: 'Bell Cat', lamp_row_ringer: 'Lamp Cat',
  mended: 'Patched Cat', stitched_brute: 'Stitched Cat', needle_thrower: 'Needle Cat', mender: 'Tailor Cat', grave_stitcher: 'Grave Cat', seam_weaver: 'Yarn Cat',
  storm_bound: 'Storm Cat', uncounted_drifter: 'Harbour Cat', shore_reaver: 'Sea Cat', tide_breaker: 'Tide Cat',
  first_to_stop: 'The First Cat', stormcaller_rival: 'Rival Cat', the_usurper: 'The Usurper Cat', harbour_extinguisher: 'Snuffer Cat',
};
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const model = await io.read('public/models/creatures/wolf.glb');
const [mesh] = model.getRoot().listMeshes(), [skin] = model.getRoot().listSkins(), binds = skin?.getInverseBindMatrices();
if (!mesh || !skin || !binds) throw new Error('the wolf has no skeleton');
const names = skin.listJoints().map((joint) => joint.getName());
const rest = names.map((_, index) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(binds.getElement(index, [])).invert()));
const at = (bone: string): Vector3 => rest[names.indexOf(bone)] ?? new Vector3();
const parts = new Map<string, Record<'place' | 'normal' | 'joints' | 'weights', number[]>>();
function add(colour: string, bones: readonly string[], shape: BufferGeometry, striped = false): void {
  const flat = shape.toNonIndexed(), points = flat.getAttribute('position'), normals = flat.getAttribute('normal');
  for (let start = 0; start < points.count; start += 3) {
    const depth = (points.getZ(start) + points.getZ(start + 1) + points.getZ(start + 2)) / 3;
    const name = striped && Math.sin(depth * 14) > 0.45 ? 'Stripe' : colour, part = parts.get(name) ?? { place: [], normal: [], joints: [], weights: [] };
    parts.set(name, part);
    for (const index of [start, start + 1, start + 2]) {
      const point = new Vector3().fromBufferAttribute(points, index);
      const near = bones.map((bone) => ({ joint: names.indexOf(bone), pull: 1 / (at(bone).distanceToSquared(point) + 0.01) })).toSorted((a, b) => b.pull - a.pull).slice(0, 4);
      const total = near.reduce((sum, { pull }) => sum + pull, 0);
      part.place.push(...point.toArray()); part.normal.push(normals.getX(index), normals.getY(index), normals.getZ(index));
      for (let slot = 0; slot < 4; slot += 1) { part.joints.push(near[slot]?.joint ?? 0); part.weights.push((near[slot]?.pull ?? 0) / total); }
    }
  }
}
const ball = (colour: string, bones: readonly string[], centre: Three, size: Three, striped = false): void => add(colour, bones, new SphereGeometry(1, 20, 28).rotateX(Math.PI / 2).scale(...size).translate(...centre), striped);
const limb = (bones: readonly string[], width: number, striped = false): void => add('Fur', bones, new TubeGeometry(new CatmullRomCurve3(bones.map(at)), 28, width, 8), striped);
ball('Fur', ['Back', 'Torso', 'Torso2', 'Torso3'], [0, 1.62, 0.12], [0.44, 0.47, 1.15], true);
ball('Chest', ['Torso3'], [0, 1.5, 0.95], [0.34, 0.42, 0.42]);
ball('Fur', ['Neck1', 'Neck3', 'Head'], [0, 1.95, 1.4], [0.33, 0.36, 0.5]);
ball('Fur', ['Head'], [0, 2.25, 1.98], [0.62, 0.54, 0.52]);
ball('Chest', ['Head'], [0, 2.08, 2.4], [0.27, 0.19, 0.2]); ball('Nose', ['Head'], [0, 2.18, 2.58], [0.08, 0.06, 0.05]);
limb([1, 2, 3, 4, 5, 6, 7, 8].map((link) => `Tail${link}`), 0.12, true);
for (const [side, sign] of [['L', 1], ['R', -1]] as const) {
  add('Fur', ['Head'], new ConeGeometry(0.24, 0.5, 4).rotateZ(-0.3 * sign).translate(0.36 * sign, 2.8, 1.92));
  add('Nose', ['Head'], new ConeGeometry(0.14, 0.32, 4).rotateZ(-0.3 * sign).translate(0.35 * sign, 2.76, 2.03));
  ball('Eyes', ['Head'], [0.25 * sign, 2.33, 2.42], [0.12, 0.13, 0.07]); ball('Stripe', ['Head'], [0.25 * sign, 2.33, 2.48], [0.035, 0.11, 0.03]);
  limb([`FrontUpperLeg.${side}`, `FrontLowerLeg.${side}`, `IKFrontLeg.${side}`, `FF.${side}`], 0.15);
  limb([`BackLeg.${side}`, `BackUpperLeg.${side}`, `BackLowerLeg.${side}`, `IKBackLeg.${side}`, `FFB.${side}`], 0.17);
  ball('Chest', [`FF.${side}`], [0.33 * sign, 0.12, 1.2], [0.18, 0.12, 0.24]); ball('Chest', [`FFB.${side}`], [0.34 * sign, 0.12, -0.85], [0.18, 0.12, 0.24]);
}
for (const old of mesh.listPrimitives()) old.dispose();
const [buffer] = model.getRoot().listBuffers();
const data = (type: 'VEC3' | 'VEC4', array: Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>): Accessor => model.createAccessor().setType(type).setArray(array).setBuffer(buffer ?? null);
for (const [name, part] of parts) mesh.addPrimitive(model.createPrimitive()
  .setMaterial(model.createMaterial(name).setBaseColorFactor([...(COLOURS[name] ?? [1, 1, 1]), 1]).setRoughnessFactor(0.85).setMetallicFactor(0))
  .setAttribute('POSITION', data('VEC3', new Float32Array(part.place))).setAttribute('NORMAL', data('VEC3', new Float32Array(part.normal)))
  .setAttribute('JOINTS_0', data('VEC4', new Uint8Array(part.joints))).setAttribute('WEIGHTS_0', data('VEC4', new Float32Array(part.weights))));
await model.transform(weld(), prune({ keepLeaves: true }));
await io.write(`public/${BODY}`, model);
const change = (path: string, edit: (row: Fields) => Fields, more: (rows: Fields[]) => Fields[] = (rows) => rows): void => writeFileSync(path, `${JSON.stringify(more(each(JSON.parse(readFileSync(path, 'utf8')), path, fields)).map(edit), null, 2)}\n`);
change('data/monsters.json', (row) => {
  const id = text(row, 'id', 'monster'), name = CATS[id];
  return name === undefined ? row : { ...row, name, rig: 'cat', bodyMaterial: 'hide', tint: COATS[Object.keys(CATS).indexOf(id) % COATS.length], gear: [], wear: [] };
});
const dye = (palette: Fields): Fields => ({ ...palette, tints: [...new Set([...items(palette['tints'], 'tints'), ...COATS])] });
change('data/factions.json', (row) => ({ ...row, palette: dye(fields(row['palette'], 'palette')) }));
change('data/rigs.json', (row) => row, (rows) => {
  const others = rows.filter((row) => row['id'] !== 'cat'), wolf = others.find((row) => row['id'] === 'wolf') ?? {};
  const moves = others.flatMap((row) => Object.keys(fields(fields(row['clips'], 'clips')['actions'], 'actions')));
  const actions = Object.fromEntries(moves.map((move) => [move, { clip: 'Gallop_Jump', impactFraction: 0.95 }]));
  return [...others, { ...wolf, id: 'cat', url: BODY, clips: { ...fields(wolf['clips'], 'clips'), actions }, coat: { kind: 'fur', dull: 0, pale: '#fff4e0', depth: 1, marks: 0, bare: ['Nose', 'Eyes', 'Chest'], eyes: { color: '#9dff57', part: 'Eyes' } } }];
});
const assets = readFileSync('ASSETS.md', 'utf8'), above = '| `public/models/creatures/rat.glb`';
if (!assets.includes(BODY)) writeFileSync('ASSETS.md', assets.replace(above, `| \`public/${BODY}\` | The Cat body, on the Wolf's skeleton | Built by \`tools/build-cat.ts\` | MIT |\n${above}`));
const cues = fields(JSON.parse(readFileSync('data/audio.json', 'utf8')), 'audio');
const meow = [{ sound: 'cat_meow', volume: 0.7, maxVoices: 2, cooldown: 0.6, pitch: [0.85, 1.2] }];
writeFileSync('data/audio.json', `${JSON.stringify({ ...cues, aggro: { ...fields(cues['aggro'], 'aggro'), ...Object.fromEntries(Object.keys(CATS).map((id) => [id, meow])) } }, null, 2)}\n`);
writeFileSync('data/sound-ids.json', `${JSON.stringify([...new Set([...items(JSON.parse(readFileSync('data/sound-ids.json', 'utf8')), 'sound ids'), 'cat_meow'])].toSorted(), null, 2)}\n`);
const rate = 22050, count = Math.floor(rate * 0.7), wave = Buffer.alloc(44 + count * 2);
wave.write('RIFF', 0); wave.writeUInt32LE(36 + count * 2, 4); wave.write('WAVEfmt ', 8); wave.write('data', 36); wave.writeUInt32LE(count * 2, 40);
for (const [slot, value] of [16, 0x10001, rate, rate * 2, 0x100002].entries()) wave.writeUInt32LE(value, 16 + slot * 4);
for (let index = 0, phase = 0; index < count; index += 1) {
  const time = index / count, mouth = 1 + 9 * Math.sin(Math.PI * time) ** 2;
  phase += (2 * Math.PI * (430 + 260 * Math.sin(Math.PI * Math.min(1, time * 1.3)) - 120 * time)) / rate;
  const tone = [1, 2, 3, 4, 5, 6, 7, 8].reduce((sum, over) => sum + Math.sin(phase * over) / (1 + Math.abs(over - mouth / 2)), 0);
  wave.writeInt16LE(Math.round(7000 * tone * Math.min(1, time * 12, (1 - time) * 5) / 2), 44 + index * 2);
}
mkdirSync('public/audio', { recursive: true }); writeFileSync('public/audio/meow.wav', wave);
writeFileSync('public/audio/manifest.json', JSON.stringify({ sfx: { cat_meow: ['meow.wav'] }, voice: {} }));
```

2. Run `node tools/build-cat.ts`.
3. Let the game play the meow. In `src/main.ts`, in the line that starts with `const sound: GameAudio`, replace `import.meta.env['VITE_ASSET_BASE']` with `new URL(import.meta.env.DEV ? '/audio/' : 'audio/', document.baseURI).href`. Change only that line.
4. Change the words that still say echo: `Defeat the echoes`, `Hold at the center until the echoes wake` and `Move to the center of the circle to wake the echoes` in `sim/world/objective.ts`.
5. Run `npm run build:gamepix`, then look at the cats as "Check your remix" says.

People you talk to, the Timekeepers and the animals stay as they are. To make one a cat, add its id to `CATS`. For another animal, change the `ball` and `limb` lines. The numbers are metres before the rig's `scale` of 0.43; the bones are the ones in `public/models/creatures/wolf.glb`.

## Change the look, the sound and the levels

- **Levels**: one file for each zone in `data/zones/`. `data/zones/hall_of_time.json` is the first fight, `data/zones/under_hall.json` the first cave. `tiles` is the floor plan (each letter is a surface named in `floors`), `packs` says which monsters stand where, `props` what stands around, `exits` where it leads.
- **Light and mood**: `ambience` in a zone holds `background`, `skyColor`, `keyColor`, fog and `haze`. Some light is baked into `public/textures/light-bakes/`. Changing colours and packs is safe. If you move props or tiles, the old baked light stays where it was; delete the zone's entry from `data/light-bakes.json` to go without.
- **Ground**: `data/surfaces.json`. **Weather**: `WEATHER` in `src/render/weather.ts`. **Interface colours**: `--storm`, `--ember` and `--panel-bg` in `src/hud/hud.css`.
- **Sound**: a clone is silent, because the original's sounds may not be passed on. `data/audio.json` says which sound id plays when. To add your own, do as the example does: files and `manifest.json` in `public/audio/`, and the one line in `src/main.ts`. Music and voices work the same way. `npm run dev` stays silent unless the address ends in `?sound=1`.
- **Your own title**: "The Lost Storm" and its logo are not covered by the licence, so give the remix its own name: `<title>`, `description`, the `og:` and `twitter:` lines and the two `<span>`s of the `title-name` heading in `play/index.html` (a small word above a large one), and `src/hud/tree-share.ts` and `src/hud/build-card.ts`. The feedback card never opens without a server.

## How the code is laid out

`data/` is the content, `sim/` the game's rules (no drawing, no browser), `src/render/` draws, `src/hud/` is the interface, `src/main.ts` starts everything, `tools/` builds things. The [README](README.md#layout) has the full map and [AGENTS.md](AGENTS.md) the house rules. The ones that fail a test: no comments in code, no `any`, no native controls.

## Keep it working

- **Paths stay relative**, no requests to other servers. A model or texture is named in the data without a leading slash (`models/...`).
- **No camera, no server.** The game already starts without them. **Saves work**: the arcade keeps `localStorage` for each game and player, and the hero is saved there. Use `createBrowserStore` from `src/storage.ts`, which fails quietly where it is missing. Do not set `VITE_SERVER_URL` or `VITE_ASSET_BASE`; the build stops if you do.
- **Ids stay.** Change `name`, not `id`: saves, quests, sounds and zones find things by id.
- **The content is checked** when the game starts and when it builds. The error names the row and what is wrong with it.
- **Phones** get touch controls from `src/mobile/`. Look at your remix at 390 x 844 and at 844 x 390.
- **Looks unused, is needed**: `public/models/rl/`, `data/footprints.json`, `data/sound-ids.json`, and the `*-none.ts` files, which this build swaps in.

## Check your remix

1. `npm run build:gamepix` passes, and so does `node --test test/rules.test.ts`. `npm test` runs for many minutes and also checks that the content is the original's, so some tests fail in every remix. That is fine when a failing test is about something you changed on purpose.
2. `npx vite preview --outDir dist-gamepix` prints an address. Open it, press Enter, then "Enter the storm". Walk until a journal appears, pick it up and close it, pick up the weapon that appears next, and walk on into the Hall of Time. The first monster is about 30 metres away. The console stays free of errors.
3. In `npm run dev` a script can skip ahead, muted, with `window.storm`. Set `localStorage['lost-storm.hero'] = 'man'` before the page loads, click `#title-enter`, and wait until `storm.world.time` rises. `storm.world.player.stats` holds the hero's numbers. Without a graphics card, start Chromium with `--use-angle=swiftshader --enable-unsafe-swiftshader`; loading takes a minute, the way to the hall another, and the game runs slowly: wait for states, do not count seconds. A warning that a rig has not loaded yet is normal; the body appears a little later.

```js
const w = storm.world, exit = w.zone.exits[0];
storm.send({ type: 'bench', hero: { seed: 1, level: 1, weapon: 'rusted_blade', bar: ['cleave'] } });   // a sword in hand
w.wake = null; w.player.flags.opening = 'done'; w.player.flags.first_blade = 'found';
w.player.pos.x = exit.x; w.player.pos.z = exit.z;
storm.send({ type: 'travel', exit: exit.id });   // wait until w.zone.id is 'hall_of_time' and w.time rises again
w.monsters.map((m) => m.def.name + ' ' + m.def.rig);   // who is here, in which body
const m = w.monsters[0]; w.player.pos.x = m.pos.x + 2; w.player.pos.z = m.pos.z + 2;   // stand beside the first one
w.player.life = 1;   // to see the death screen soon
```

4. Get the uploader outside the repository and let it check the build:

```bash
curl -o ../openwebarcade.mjs https://openwebarcade.com/cli/openwebarcade.mjs
node ../openwebarcade.mjs check dist-gamepix --remix-of the-lost-storm   # adds LICENSE to the build
```

## Credit

[LICENSE](LICENSE) (MIT) and every copyright line stay as they are. [ASSETS.md](ASSETS.md), `licenses/` and the Credits on the title screen (`title-credits` in `play/index.html`) stay too, because many models are CC BY. Add your own name next to them, not in their place. Please also keep the line "Built by Mergestorm" on the title screen (`title-maker` in `play/index.html`) and put your own name beside it; the licence does not require it, it is a request.
