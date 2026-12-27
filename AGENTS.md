# The Lost Storm

A single-player isometric action RPG on Three.js, in TypeScript, built with Vite. It runs in the browser with no server; an optional cloud save backend is described in the Persistence section below. See [README.md](README.md) for how to run it and how the code is laid out.

## Code comments

Do not write comments in code. No block comments, no line comments, no JSDoc, no docstrings used as comments, no TODO notes. Do not replace a comment with a shorter one.

Agents read this source. Names, types, and tests carry the meaning. A comment that explains a change, a workaround, a tuning value, or a ticket belongs in the commit, the issue, or the PR.

Leave type directives, shebangs, generated-file banners, and legal notices. Lint suppression comments are banned too: fix the code instead.

This applies to TypeScript, GLSL, CSS, and shell. It does not apply to Markdown, JSON data descriptions, or user-facing copy. `test/rules.test.ts` enforces it.

## Types

All game and tool code is TypeScript with `strict` on and every extra strictness flag in `tsconfig.json`. Do not add `.js` files. The one exception is the model trainer in `rl/`, which is Python (see Training a model).

- Give every function an explicit return type and every parameter a type. Give every exported value and every state object a named `interface` or type.
- Do not use `any`, `@ts-ignore`, `@ts-expect-error` or `@ts-nocheck`. Do not use the non-null `!`; check the value instead.
- Do not cast to get past the checker. Data that comes from outside the type system (JSON files, `localStorage`, a loaded GLB) is `unknown` until a reader function has checked it. `sim/content/read.ts` has the readers.
- Prefer a discriminated union over a string field plus optional fields. Handle every member of a union in a `switch`; the lint rule `switch-exhaustiveness-check` fails on a missing case.
- Mark fields `readonly` unless the code mutates them.
- Keep a function at 400 lines or fewer, and move a part that stands on its own into its own file before it gets there. `test/rules.size.test.ts` lists the older functions that are still longer; that list only gets shorter.

## Lint

`npm run lint` runs oxlint with type information (`.oxlintrc.json`). It must report zero errors and zero warnings. Do not add a suppression comment and do not turn a rule off to get a change through.

Before every PR run all three and get zero errors:

```
npm run typecheck
npm run lint
npm run test:affected
```

`npm run test:affected` runs only the tests your branch can affect (its diff against `origin/main` plus uncommitted and untracked files), split over up to four processes, in a few seconds. Run it through the machine's test lane. `npm test` is the whole suite, split over up to four processes that each run their files together; it takes minutes, not seconds, and the merge queue runs it on four machines. `npm run test:isolated` is the whole suite with one process per file; CI runs it on `main` every six hours.

## Before you submit

Run `npm run typecheck`, `npm run lint` and `npm run test:affected` through the machine's lanes (`~/Dev/ops/lanes/lane check --` for typecheck and lint, `~/Dev/ops/lanes/lane test --` for tests). `test:affected` runs only the tests your diff can reach, plus the rules test, in a few seconds. Run `npm test` (the whole suite) only after changing configuration, the lockfile or shared test support. Never start `node --test` over the whole tree yourself. Tests never start a server, a browser or a process, and never wait on real time: use the fake clock. A test that reads files from disk (imports `node:fs`) must match a rule in `tools/affected-rules.json` (`alwaysRun`, an `importers` rule's `alsoRun`, or an `only` run); importing a file or naming its path from the root does not satisfy `tools/affected.test.ts`. `CI_GATE` is on, so a failure on `CI result` stops your pull request from landing: fix it in that pull request.

## Logic and rendering are separate layers

- `sim/` is the game: stats, combat, skills, monster behaviour, pathfinding, loot, inventory, progression, saving. It is plain TypeScript. It never imports Three.js or anything from `src/`, and never touches `window`, `document` or `localStorage`. It runs in Node, which is how it is tested.
- `src/` draws the game and reads input. It reads the world state and the events `stepWorld` returns, and sends commands back. It never changes world state directly.
- The live server is a separate repository that imports this one: many files in `sim/`, plus `src/backend/live.ts` and `src/hideout/fx-capture.ts` with what they import. Its imports do not show up in a search here. Before you rename, move or delete an exported name in those files, check the server or keep the old name working; its tests do not run in this repository's CI.

A change to how damage is rolled, how a skill hits, how a monster decides, what drops or how a level is gained goes in `sim/` with a test, never in `src/`.

## Patching three.js

three.js is never forked and never edited in `node_modules`. Code that measures or tunes three.js itself, rather than drawing the game, lives in `src/three-kit/`: one module per file, using only the renderer instance, object hooks and `ShaderChunk`, each with an anchor test that reads the three.js source it depends on and fails when an upgrade removes it. A module that changes behaviour lands with fight bench numbers from before and after. See [src/three-kit/README.md](src/three-kit/README.md).

## Training a model

The game trains its own model to play it. The game side is TypeScript in `sim/rl/` (the arena, what the model sees, what its actions do, the reward, replays) and `tools/rl/` (the process the trainer talks to over stdin and stdout). The trainer is Python in `rl/`, managed by `uv`, and is the only Python in the repository. Python there follows the same spirit: no comments, type hints on every function. See [rl/README.md](rl/README.md).

- `sim/rl/contract.ts` is the contract between the game and the model, and `sim/rl/contract.test.ts` pins its fingerprint. Describe a skill, a monster or anything else the model sees by its numbers, never by its id, so a balance change or a new skill needs no new input. A change to the layout raises `RL.version` and updates the pinned fingerprint in the same pull request.
- A change to how the arena, the reward or the observation works goes in `sim/rl/` with a test, like any other sim change.
- Training runs, checkpoints and replays live in `rl/runs/`, which is ignored. Never commit a checkpoint.

## Persistence and the optional backend

`src/backend/` is the only code that loads or saves progress. `main.ts` talks to a `Backend` (`load`, `save`, `reset`, `flush`). The local implementation is the `localStorage` behaviour the game always had. The remote one exists only when `VITE_SERVER_URL` is set.

- With the variable unset the game makes no network request. A plain clone must keep working offline.
- A backend never fails the game. Network errors, timeouts and bad answers are absorbed and retried, and the game keeps saving locally. Only `load` (started first, so it overlaps the character load) and `reset` (before the page reloads) wait for the network, three seconds at most each. `reset` must keep waiting: a reload that outruns it would load the old cloud copy back.
- Nothing from the network is trusted unchecked: a response is read with `readSave` before it is used, and an account token is only ever sent to the server address that issued it. A regional ticket is a socket identifier issued specifically for the main server to bind over its private control connection. Only the authenticated main socket that advertised the endpoint may receive that identifier. Never send a login credential to the regional socket.
- Console output goes through `src/backend/console-log.ts`, the one file in `src/` exempt from `no-console` (as `tools/` is).
- Nothing about a particular server belongs in this repository beyond the protocol types in `src/backend/api.ts` and `src/backend/live-protocol.ts` and the `VITE_SERVER_URL` entry in the README.
- Signing in is `src/backend/account.ts` (the decisions, tested with the fake server), `src/account-flow.ts` and `src/title-account.ts` (the title-screen control) and `src/google-identity.ts` (the only file that touches Google's script). The Google client id comes from the server at run time, never from this repository, and no Google asset is committed. After a sign-in or a sign-out the page reloads, so the save backend never runs with a stale token.
- A guest with a level to lose is asked to sign in by `src/keep/`: `keep-prompt.ts` decides (tested), `keep-view.ts` draws the line in the lobby sheet and the card in play, `keep-start.ts` wires both to the title's sign-in. It is not a second sign-in: its button leads to the title's control. Before any sign-in request the account flow calls `beforeSignIn`, which saves on this device and marks the sync record pending. When the sign-in links the guest (the identity is new to the server) that record is kept, and it, not the upload, carries the character through the reload. A sign-in to an identity that already has a character follows `merge.ts` as before: the character that is further along is kept.
- The shared Hideout and the chat are `src/backend/live.ts`, which owns the main connection. The browser transport in `src/backend/regional.ts` opens one extra combat socket when the main socket is open, the server has advertised a supported endpoint and the party has at least two members. The main connection opens while the player is in play: against a server that welcomes it with the General chat it stays open in every zone and enters the Hideout only while the player stands there; against an older server it opens only in the Hideout. Chat is General (everyone online) and whispers between two players; the slash commands are parsed in `src/hideout/chat-command.ts` and the channel decisions are `src/hideout/chat.ts`, both tested. The token goes in the first frame, never in the URL. Every frame is read by `src/backend/live-protocol.ts` before use. A drop or an old server backs off and never fails the game. Other players are drawn by `src/render/others.ts` as scenery; `sim/` never hears of them.
- The stash is one per account, shared by every character. `src/backend/shared-stash.ts` keeps it on the device under its own key, which the roster never parks, so a switch or a new character finds it; the first time it gathers every character stash on the device. Against a server that answers a shared stash beside the save, the device copy is used only while it comes from the revision the server still has; a save sends `stashRevision` so the server stores it for the whole login. A Start over and a server without a shared stash never send it. `sim/world/shared-stash.ts` lays the stash into a world (`stash` in `createWorld`'s options) under fresh item uids, and what does not fit lies kept beside the character.
- Gold is one per account too, kept beside the shared stash (`gold` in the stash record and in the server's stash). The first time, it is the sum of every character's gold; after that every character loads with it (`gold` in `createWorld`'s options) and every save hands the character's gold back. A save sends `sharedGold: true` with `stashRevision` only when the server's stash carried gold; a server whose stash carries none leaves each character its own gold.
- The decisions (which copy wins on load and on a conflict) are pure functions in `src/backend/merge.ts`. Test them there, and test the sync behaviour in `src/backend/remote.test.ts` with the fake server in `test/backend-support.ts`.

## Content is data

Monsters, skills, items, rarities, affixes, skill-tree nodes, rigs, attachments, props, the world and its zones (`data/zones/`) are JSON files in `data/`. A zone's floor is drawn from its tile map: each tile letter names a surface in `data/surfaces.json` (a tiling colour, normal and roughness texture with a size in metres), and `outside` names the surface that runs past the walls. World models in `public/models/world/` carry no textures; a prop's `surfaces` field dresses each of the model's named materials in a surface, so a new look for a wall or a pillar is a new prop entry, not a new model. Adding a monster, a skill, an item or a tree node is a data change only.

The playable heroes are data: `heroes` in `data/player.json` lists each with an id, a name and a rig, and the first is the default. The chosen hero is part of the save (`hero`), set by the `hero` command only until a weapon is in hand, and code asks `sim/hero.ts` for the rig instead of assuming one. A `hero` condition (`{"type": "hero", "is": "woman"}`) lets an encounter, a line or a quest step depend on who woke, which is how each hero is laid a weapon of their own in the opening.

How a weapon is held and what it does to a skill are data too. An attachment may name a `stance`; a rig lists `clips.stances`, and an actor holding that attachment plays the stance's idle and looks its actions up there first, falling back to the rig's own clips. An item base may list `variants` (`{skill, becomes}`), which turn one skill into another while the item is worn; the hand crossbow turns Cleave into a shot this way. The weapon's grip is modelled to fit the hand the stance's clips were authored with; clips are never edited and fingers are never posed. The only exceptions are five groups of clips this project made for the Mage's donor rig. Her dodges and flinch (`mage_dodge_roll`, `mage_dodge_slip`, `mage_hit_reel`): their finger and thumb rotations are copied, as keyed, from the pack's own `combat_idle_01`, so her hand keeps the pack's fist. Her six casts (`mage_cast_*`): the sword hand keeps that fist and the open casting hand is copied, as keyed, from the Quaternius `Spell_Simple_Shoot`. Her three standing clips (`mage_stand`, `mage_stand_bare`, `mage_crossbow_stand`): the pack's own stands with breathing, a weight shift and glances laid over the whole body, fingers untouched, and her legs posed by `tools/build-mage-idles.ts` so both feet stand flat on the floor; her arms and hair hang beside her spine in the skeleton, not under it, so a living stand is baked into a clip and never added to her spine at run time. Her resting clips (`mage_settle*`, `mage_ease*`, `mage_idle_*`, built by `tools/build-mage-idles.ts`): the body, arms and legs are posed by the tool, and every finger is copied, as keyed, from the pack's `combat_idle_01` (the hand on a weapon), `idle` (an empty hand) and `mage_crossbow_rest` (both hands on the crossbow). Her three Millwheel clips (`mage_millwheel_in`, `mage_millwheel_loop`, `mage_millwheel_out`) are authored on that skeleton by `tools/build-mage-millwheel.ts`. The planted turn uses the pack's keyed `combat_idle_01` grip and transitions to and from `mage_stand`. No other clip is edited, and no finger value is ever set by hand.

How a fight sounds is data too. A weapon base has a `weaponKind` and a monster has a `bodyMaterial`; `data/audio.json` picks a hit's layers from them: a cue may list `weapons` to play only for those kinds, a hit takes its body sound from the monster's own id, else its material, else `fallback`, a crit adds its sound to the hit, and the shield sound belongs to the `guarded` table, which the sim's blocked and broken guard events trigger. The engine never repeats a file within the last two plays of a sound. An area has its own sound tables (`areaStart`, `areaPulse` on every pulse, `areaStrike` once for a pulse that hit something however many it hit, `areaEnd`) and a brand has `brand`, all keyed by the skill's form first and then by the skill it changes. `sim/content/audio-coverage.test.ts` fails on any skill or form with no sound at its start, any area that stands 2 s or more and pulses with no sound while it stands, and any lasting area with no end sound; the few skills meant to be silent are listed with a reason under `silent` in `data/audio.json`.

If new content cannot be expressed in the data, extend the schema in `sim/content/` and its handling in the engine in a general way (a new delivery type, a new modifier target), then write the content as data. Do not special-case an id in engine or render code. `sim/content/content.test.ts` checks every cross-reference between the data files.

## Languages

English is the source language and is never edited to translate. A language is a file in `data/locales/<id>.json` plus an entry in `LOCALES` (`src/locale/locales.ts`) and in `PACK_FILES` (`src/locale/load-locale.ts`). Its `content` entries map a content path to `[English, translation]`, and `sim/content/content-text.ts` lays them over the data at load, but only on named text fields and book page lines, and only where the English still matches. Its `ui` entries map an interface string to its translation, or to its plural forms (`{"one": ..., "few": ..., "other": ...}`, picked by `Intl.PluralRules`).

Interface text goes through `sim/text/translate.ts`, which `sim/` and `src/` both use: `t('Level {level}', { level })` at the moment the text is drawn, `tn('{count} item', '{count} items', n)` for a count, and `key('Inventory')` to mark an English string kept in a constant and translated later with `t(label)`. Never call `t()` while a module loads: the language is chosen after every module has evaluated. Use `{name}` placeholders instead of string concatenation so a language can reorder the words, and never build a sentence by joining translated pieces. Logic never reads display text: compare ids, not names.

`node tools/locale/locale.ts report` prints each language's coverage. `missing <id> <out.json>` writes what a language lacks (new or changed English) for a translator, `merge <id> <in.json>` lays translations back into the file with the English they were written for, and `pseudo <id> <out.json>` writes a stretched, bracketed test language that shows unrouted text and tight layouts. The tool finds interface strings only in literal `t`, `tn` and `key` calls.

## Changelog

Every major update lands with a changelog entry: one file, `data/changelog/<YYYY-MM-DD>.json`, named for the day the update goes live, holding `date` (the same day), `version`, `stage`, a short `title` and its notes. The notes say what a player notices, not what the code does: lead with a one-sentence `summary` and up to four `highlights` (a short title, a sentence or two, and a 1200x675 WebP picture under `public/changelog/<version-slug>/` with its `alt`, or `null` when there is none yet), then headed `sections` (New, Balance, Quality of life) holding at most twelve plain sentences across all of them, and last a short `tech` list for numbers and engine changes. An entry with only plain `lines` (at most twelve) still reads, as the alpha entries do. No markup, no em dashes, no unreleased story, and only what is in the live game.

Every release a player would notice gets the next version, written as `major.minor` (`"1.1"`): a minor step (1.1, 1.2, ...) for a normal release, a major step (2.0) for a big milestone. `stage` is `"alpha"` or `"beta"`; the alpha ran from 0.1 to 0.6 and the beta opened at 1.0, so every new entry is `"beta"` until the game leaves it. The label a player sees ("Beta 1.0") comes from `versionLabel` in `src/changelog/entry.ts`, the checked reader that the build tools and the game share.

The home page's "Latest update" shows the newest entry and `/changelog/` lists them all with their versions, both built from these files (`tools/changelog/`). The build also writes the newest version on the title screen and carries the newest entry in the play page, so a returning player sees a one-time "What's new" notice for it (`src/whats-new/`); a new player's device is only marked as having seen it. The entry lands once per release in its own pull request, written by whoever moves the release, not in each feature's pull request: two features adding lines to the same day's file bounce each other. A small fix needs no entry; a release that a player would notice does. `src/changelog/entry.test.ts` and `tools/changelog/read.test.ts` fail on an entry with a missing or malformed date, version, stage, title or lines, a file whose name and date differ, two entries on one day, a repeated version, versions that do not rise with the date, or an alpha entry after a beta one.

## The guide's measured numbers

`tools/guide/measured.json` holds the numbers the guide's build pages show, with the balance fingerprint they were measured at. A pull request never re-measures them and never changes that file. A sim or data change lands with the old numbers. The guide then says, on every page that shows them, that they were measured on other balance, and `tools/guide/site.test.ts` reports that without failing. One job refreshes them on main: `npm run guide:refresh` measures a fresh worktree of `origin/main` and opens a pull request that changes only that file. The fingerprint (`tools/guide/fingerprint.ts`) skips fields that cannot change a fight: names, descriptions, icons, pictures, worn models, colours and effects. The one exception: a pull request that adds a build to the guide runs `node tools/guide/measure.ts` once at its own head and commits the result, because a build with no numbers cannot be drawn. The fingerprint still keeps, for each starting item, whether it is worn and whether it has a picture, because both decide what a new character starts with.

## Tests

Name a test file exactly after the file it tests, in the same directory: `foo.ts` is tested by `foo.test.ts`. A feature that adds tests for a file that already has a test file puts them in a topic file beside it, `foo.<topic>.test.ts` (lowercase letters, digits and hyphens, such as `bot.flasks.test.ts`), instead of appending to `foo.test.ts`. A topic test file counts as named after `foo.ts` for `test/rules.test.ts` and `tools/affected.ts`. Run `npm run test:affected` while you work and `npm test` when you want everything.

`tools/affected.ts` picks the tests from the real import graph and the rules in `tools/affected-rules.json`. A changed file runs its own test and every test that imports it, directly or through other files; a test also reaches the file it is named after and any file in `sim/`, `src/`, `test/`, `tools/` or `data/` it names by its path from the root. `data/**` also runs the content cross-check, `src/hud/**` every HUD test, `src/backend/**` every backend test. `public/**` runs the content check, which reads the models' clips. Docs and Markdown run only `test/rules.test.ts`, which runs on every change. Configuration, the lockfile, shared test support, the tool itself and any path no rule names run everything. A test that reads files from disk instead of importing them must be named in a rule; `tools/affected.test.ts` fails until it is. Tests never start a server, a browser or another process, and never wait on real time: use the fake clock and timers in `test/`.

CI (`.github/workflows/ci.yml`) starts as few machines as the change needs, because every pull request shares one line for them. A pull request starts one job, `Checks`: it installs once, then runs typecheck, lint and the affected tests, and `CI result` sums the run up. `tools/ci-plan.ts` decides what else starts, from the same import graph as `tools/affected.ts`:

- `Tests <n> of <count>`: only when the affected tests take more than 600 s of processor time by `tools/test-seconds.json`, one machine for every 600 s and at most four. A test file that takes 3 s or more gets a line there. Count the work a file does while it loads: no test's own time shows it, only a process whose `duration_ms` is far above the sum of its tests.
- The skill tree's frame budgets in Chrome: a step at the end of `Checks`, only when the change reaches the tree panel, the HUD styles or the bench.
- `Balance Lab` (`.github/workflows/balance.yml`, three levels side by side on one machine): only when the change reaches the search's code, or changes data so that the balance fingerprint moves.

The repository variable `CI_GATE` is `on`: once a pull request enters the merge queue (`mq-live`), and on the queue's `mq-batch-*` branches, the whole suite runs on four machines beside `Checks` with the frame budgets, and any failure fails its check and stops that landing. `CI result` is the one check that sums them up. A tree that passed is not tested again: the push to `main` looks for a successful run of the whole suite on the same tree (its jobs are named `Full tests` only while the variable is on) and stops there, and runs the suite itself only when it finds none. The queue rewrites a pull request's branch as it lands, which starts its workflows once more; that run sees its head on `main` and stops in a few seconds. Every six hours `npm run test:isolated` and Balance Lab run on `main` if it moved. With the variable off the queue never waits on CI: those runs are skipped, a batch branch gets an instant passing `CI result`, and a failing step is only a warning on `CI result` while every check still passes.

A pull request waits for every check on it, advisory ones too, so a slow job slows every landing. When one test in a file loops over every zone or seed and takes more than about a minute, split it into topic test files with `shareOf` from `test/share-support.ts`: the full suite can never finish before its slowest file.

## Working beside other sessions

Many sessions land work at the same time, and two additions at the same spot in one file make the later one bounce from the merge queue. Most bounces come from two features each appending to the end of the same file. So:

- New tests for an existing file go in a topic test file (see Tests), not at the end of `foo.test.ts`.
- A new panel or feature gets its own CSS file; do not append its rules to the end of a shared stylesheet.
- When you must add to a shared file (a list, a type, an import block, a JSON array), put the addition beside what it belongs with, never at the end by default.
- New content goes in its own file wherever the data has a folder for it (`data/zones/`).

## Tuning values

Game balance lives in `data/`. Every other tuning number (camera, effects, timings, HUD) lives in a named constant object at the top of its file. Do not put a bare number in the middle of a function.

## Assets and licences

This repository is meant to become public, so every file in it must be redistributable.

- Humans use the Quaternius universal skeleton. A body is `public/models/characters/<frame>.glb` (head only). Any body with the same joint names plays the clips, because `src/render/clip-fit.ts` fits each clip to the body's rest pose at load. The skeleton monsters keep the older `DEF-*` rig and its clip folder. Never bake a weapon into a character file: held gear is an attachment in `data/attachments.json`.
- Clothes are modular parts in `public/models/wear/<frame>/`, picked by `pieces` in `data/wearables.json` and bound to the wearer's skeleton by joint name. Never model clothes into a character file. Look at a new piece on its body in the browser, in every animation, before it ships.
- Ship only CC0 assets, or CC BY with full attribution. Every file under `public/models` and `public/textures` has a row in [ASSETS.md](ASSETS.md) with its source and licence, and the pack's licence text is in `licenses/`. `test/rules.test.ts` fails on a model or texture with no row.
- A phone loads a small copy of the models with the heaviest pictures from `public/models/phone/`; `src/mobile/phone-models.ts` lists them. After changing one of those models run `node tools/phone-models.ts` and commit the copy with it. `tools/phone-models.files.test.ts` fails on a copy that is out of step, and `tools/phone-models.start.test.ts` on a new hero whose files are too heavy to wait for.
- MakeHuman is banned. No MakeHuman body, garment, hair, skin, rig or build script goes into this repository, and no character is built from one. It ships no animations, so animating it always means forcing it onto another skeleton, which is what broke the hands. A new character starts from a pack whose bodies and animations ship together on one skeleton. The two still-figure props (`still_figure.glb`, `still_figure_bowed.glb`) were built from it earlier and are the only remains; `test/rules.test.ts` fails on any other mention.
- Never commit Mixamo files, Splice samples, Sketchfab downloads without a redistributable licence, or anything ripped from another game. Local-only assets go in `public/models/local/` and `public/audio/local/`, which are git-ignored.
- Do not copy another game's name, characters, art, music, levels or interface. The Lost Storm is its own world.

## Game feel

Input must answer on the same frame. A hit that lands shows it: flash, knockback, a damage number, particles, and for heavy hits a short hit-stop and screen shake. A hit-stop holds only the struck body (and the hero's swing on a heavy melee hit), never the whole world; the only world-wide slow-down is a rare eased dip on a boss, a pack leader or a huge crit, with a cooldown (`src/render/time-moment.ts`). The camera kicks once per volley, not once per monster. When you add an attack, a skill or a monster, give it all of these through the skill's data (`knockback`, `stagger`, `shake`, `hitStop`, `vfx`).

## Projectiles

Nothing flies at one constant speed. A shot leaves the hand slow, speeds up, cruises and slows down again before it ends. Every shot moves with `flightTravel` from `sim/world/flight.ts`, in the sim and wherever `src/` replays one; `speed` in the data is the mean speed over the whole range, so a change to the curve never changes how long a full flight takes. Never move a shot by `speed * dt`.

A shot looks like the thing it is. Its skill names a `body` in `vfx`: `stone`, `bone`, `needle`, `quarrel` and `thorn` are solid models in true colour with their shade baked in, `comet` and `ember` are a small hot head with a tail that grows with speed. Lightning, waves and the firebird draw their own shape. Never draw a shot as a white oval, a stretched sphere or a glowing ball: a new kind of shot is a new body in `src/render/shot-bodies.ts`. `sim/content/content.shots.test.ts` fails on a shot with no body, and `test/rules.test.ts` on one that moves at a constant speed.

A hero's cast never throws loose strands of light out of its centre; `src/render/spell-trails.ts` draws those for monsters and bosses only. Wide waves are a thin front over a clear floor, never a filled disc of light.

## Effects on the ground

Ground effects are drawn as light through the shared ground-light shader (`createGroundLight` in `src/render/ground-light.ts`): area markers, reach indicators, novas, telegraphs, roots, wards, click markers. Its fill, band, wave, sector and lane forms are parameters of that one shader. Never draw a ground effect as a flat ring, disc or hard-edged shape, or with a perfect outline: no `RingGeometry`, `CircleGeometry`, `TorusGeometry`, `LineLoop` or full-circle sector mesh. Every edge is feathered, the outline is broken by noise, and strength eases in and out. Radius and timing come from the sim. `test/rules.test.ts` fails on a flat shape outside its short allowlist of non-effect uses.

Places are not effects. A waypoint, a way between levels and a checkpoint are solid models from `data/markers.json` (a zone's waypoint, exits and checkpoints may name a `marker`; the default comes from the role, and an exit to a deeper level is a way down). Their light belongs to the object: lit carvings, a lit focal piece, a surface inside the frame, a small point light. Never mark a place with a pool of ground light; `test/rules.test.ts` fails on a marker kind with no model and on render code that draws ground light while reading a zone's waypoint, exits or checkpoints.

## HUD motion and style

Every user-visible change in the HUD animates with spring motion: panels opening, text that changes, bars, buttons. Nothing may jump from one frame to the next. Use the `--spring-*` easings and durations in `src/hud/hud.css`; do not write ad-hoc timings or cubic-bezier curves. The one exception is a continuous ambient loop that is not a state change, such as the liquid drifting in the globes: it uses the `--drift-ease` and `--drift-ms` tokens defined beside the springs, never a bare timing.

A style value that changes while the game runs (a custom property an effect drives every frame) is written on the element that reads it, or on the smallest element that holds every reader, never on `body` or the root element. A custom property is inherited, so a change on the page re-styles every element under it: with the HUD's four thousand elements that is a full style pass of about 20 ms in that frame, on every frame the value moves. `test/rules.test.ts` fails on a property written on `document.body` or `document.documentElement`.

No thick or bright borders, outlines or focus rings, no pill-shaped radii, and small corner radii. Panels are clean, dark and translucent.

## Site page layout

A browsing page (the Armory, the Auction House) is an app screen: on a desktop window the document never scrolls, the list is the one scroller, and the detail card is as tall as its content. On a phone the page itself scrolls and nothing inside it does. Never put a scrolling box inside a page that scrolls. The page uses the same side gutters as the site header, its controls sit in one toolbar row, and a filter is a dropdown, never a second row of tabs.

## No browser-native controls or pop-ups

The game never shows the browser's or the operating system's own UI. No `<select>`, `<option>`, `<datalist>`, native `<dialog>` or `showModal`, `alert`, `confirm`, `prompt`, native date, colour or file pickers, number fields with spin buttons (`type="number"`; use a text input with `inputmode`), or `title` tooltips. Every dropdown, menu, dialog, tooltip and picker is drawn by the HUD's own components, styled and animated like the rest of the HUD: a choice list is `src/hud/dropdown.ts`, a hint on an item is the HUD tooltip. Where there is no HUD tooltip (the title and landing screens), an icon carries `aria-label` and nothing else.

A new dropdown, menu, dialog, tooltip or picker is looked at in a real browser at device scale 1 and 2, and at the phone layout, before it ships: padding and alignment measured from the DOM with `getBoundingClientRect`, text and carets checked for blur, clipping and an off-centre glyph, and the open and close frames captured to show nothing swaps in one frame. `test/rules.test.ts` fails on any of the native controls above in shipped code.

## No sound during development

Never play the game's audio from an agent session, headed or headless, unless the task is testing audio. A dev build (`npm run dev`) is silent by default: `src/audio/dev-sound.ts` hands the audio system no asset base, so it builds no audio graph and fetches no sound. Only a page opened with `?sound=1` plays sound; do not add it unless you are testing audio. Production builds are unchanged. Never launch a desktop app (Docker Desktop or any other) from a session.

## Git

Never push to `main`. Every change goes on a branch and lands through a pull request.

## Existing gear

Preserve existing gear when changing balance. Keep saved rolls, built-in bonuses and powers stable across loading, equipping, storage and trading. Version new rules where needed and test both old and new items. Changing existing equipment requires explicit owner approval for that specific change.

For #3514 only, the owner approved applying the shared built-in stats to all existing and new non-legendary armour (head, chest, hands, legs and feet), including equipped, stored and traded items. Preserve saved random rolls, existing weapon and charm bonuses, and legendaries. This exception does not authorize later retroactive changes.
