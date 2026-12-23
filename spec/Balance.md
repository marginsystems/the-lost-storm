# Balance Lab

Run from the client root with Node 22.23, Lean 4.24 and Java with a recent TLC jar. The full command fails on a failed proof, unsafe state, failed temporal property, simulation exception or reported violation.

```sh
export TLA2TOOLS=/absolute/path/to/tla2tools.jar
export ELAN_TOOLCHAIN=leanprover/lean4:v4.24.0
sh spec/check-balance.sh
```

For just the simulator run `node tools/balance/lab.ts`. Both commands accept an optional output directory, defaulting to `simulate-out/balance`. The channel regression also runs in the ordinary test suite. See [TLA+ installation](README.md). Use a separate output directory per revision and compare the reports with the same seeds.

## Reading the results

- **failures.json** lists violated bounds and reproduction keys. An empty list means the tested bounds held. Check the command exit status before reading results because a crash may leave an old report.
- **skills.csv** covers every definition, including monster and internal skills, with each isolated tree node and item power. The resolver keeps the base skill ID for variants. Hit is a reference expected hit, excluding target defenses. This is a sensitivity sweep. An isolated modifier may require prerequisites or different gear in a real build.
- **gear.jsonl** contains seeded rolls for every item base and both endpoints for every affix at minimum and maximum level. The lab applies stat modifiers and checks finite stats and ordered damage bounds. It also applies each node's stat modifiers. These probes do not enumerate all legal affix combinations.
- **fights.jsonl** gives the generated legal route, kit weapon, level and seed for each monster and each monster modifier on an ordinary monster. Every case runs at levels 1, 40 and 80 with a shared seed per level. The pilot tries a ready action every half second and holds channeled attacks. A single miss may reflect positioning or interruption. No damage across all three levels fails the check for attackable enemies. The targetable field identifies neutral and sealed cases.
- **channels.json** exercises every channel against zero, one, six and twelve mobile dummies at three speeds. Millwheel also gets isolated +1 and +2 life-on-hit effects. Hero life resets to a quarter each frame to expose healing capacity. Mana is never reset. The first frame exceeding the burst plus refill allowance is recorded in violation. A zero means no violation. The current starter fixture must run dry in five to eight seconds, and the pack regression limits the speed penalty to half a second. These limits are design decisions.

## Comparing basic attacks

A damage definition can give a flatPerLevel amount. Skill resolution adds that amount for every hero level after the first to both ends of the flat damage range, then applies the skill damage multiplier. An optional fullGrowthLevel scales the bonus by the fraction of that level reached, capped at one. Spell Strike reaches full growth at level 20 so its early damage stays lower. The weapon component keeps its own scaling. Spell Strike uses this to give low weapon rolls a damage floor without changing saved items. Compare the resolved form at the hero's level when testing the attack. The isolated skill catalogue uses level one.

## Why the cost scales

The first turn costs four mana. Each later turn pays and refunds in proportion to its scheduled interval divided by the base interval. At 0.32 seconds, sustained empty spins spend 12.5 mana per second. Contact returns 1.875 per second and killing every turn returns another 3.125. Even with five mana per second regeneration, that leaves 2.5 per second net drain. Unbroken Rhythm cuts the cost to three and scales refunds by 3/4. With a kill and capped regeneration the return is 2.8 per turn, leaving 0.2 drain. External grants such as flasks, other triggered powers and level-ups are separate. Gear rolls are unchanged.

The hero has a shared attack recovery pool of 5% of maximum life, initially full, replenished in one second. Exhausted requests are discarded. A one-second observation starting with full credit can see nearly two allowances. Passive regeneration and flasks remain independent.

## Formal scope

Balance.lean proves a capped pool bound for any finite request sequence, a finite paid-turn bound given strictly positive discrete drain, and preservation of the drain inequality under positive integer scaling. Balance.tla checks both standard and discounted turns at the shipped base interval in hundredths of a mana and hundredths of a life point for a 100-life hero. model.ts generates the constants from the live content. TLC explores misses, hits and killing turns with maximum permitted regeneration, and empty, full and twelve-target recovery requests. Weak fairness rules out indefinite stuttering while a pulse is affordable. A violating trace identifies the failing state. These are abstractions. Frame rounding, startup, changing speed and contact geometry are exercised by stepWorld. Neither formal tool proves the TypeScript implementation equivalent or judges whether a fight is enjoyable.

## Search for unusually strong and weak combinations

Use **Actions → Balance Lab → Run workflow**. Choose a seed, hero level, round count and builds per round. The job summary ranks the candidates. Download the balance-search artifact of a level for the full routes, rolled gear, lineages and combat logs. Pull requests and pushes to main touching game data, the simulator, search tools, Balance specifications or the workflow run the same search at levels 20, 50 and 80, side by side on one machine. The three searches share one thread per core and hand it their fights one at a time, and the results do not depend on how many cores there are. A change to only translations, the changelog, sounds, light bakes or simulator tests does not start it, because the search never loads those files; `tools/affected.balance.test.ts` fails if it ever does. A newer push to a pull request cancels the search it replaces. A flagged build calls for review. A simulator error fails the job. No player data or learned checkpoint is needed.

From the root of a clean checkout with dependencies installed, run the default level-20 search or choose a budget and output folder.

```sh
node tools/balance/search.ts
node tools/balance/search.ts 31415 50 8 24 simulate-out/my-search
```

Arguments in order are seed, level, rounds, width and output directory. The level may be several in quotes, such as `"20 50 80"`; each then writes to a folder of its own inside the output directory. Default values are 31415, 20, 4, 12 and simulate-out/search. The manual workflow defaults to 8 rounds of 24. The search evaluates up to width × (1 + rounds) unique builds before confirmation. Large budgets take longer and can exceed the workflow time limit. For a replay, check out the same commit and use the command in summary.md. Use a new folder for each run you want to retain.

Each founder spends its available level points and fills its active bar from unlocked abilities. Founders cycle through weapon groups. Three legendary slots and four rare slots keep the item budget comparable. The reference weapon in build.weapon selects a group. The actual rolled weapon is gear.weapon. Each generation retains both ends of the ranked history. Descendants reroll items and affixes, move legendary slots, change individual skills or passives, regrow part of the tree, or combine equipment and build changes. Duplicate candidates are skipped.

Each candidate faces a level-scaled Colossus and a pack of six Brutes. Training uses the search seed and offsets +9 and +10. Each encounter selects the highest median score from primary attacks and a rotating skill bar, each with or without dodging. Dodging aims five units away from the closest enemy at the start of each eight-action cycle if the dodge is available. It tests bonuses that require a roll. The policy field on each fight identifies the strategy. It measures the fraction of original enemy life removed, adds the fraction of eight seconds left on a clear, and adds one quarter of the surviving hero's life fraction. The two encounter scores have equal weight. This favors fast clears and survival. It does not measure support value, long encounters, PvP or optimal human rotations.

Every candidate replays on three unseen seeds with its training strategy fixed per encounter. The pilot acts as soon as it is idle, lets the engine approach targets and advances past refused casts. Steering still updates every four frames. On each seed the reference is the median of that seed's initial cohort. A strong flag requires all three ratios above 1.30. A weak flag requires all three below 0.70. A parent delta is the median paired change in raw score, which can differ from the displayed ratio. Use history[ID] in search.json to inspect the full build, its parent and training casts. The validation entries include individual trial results. Treat the thresholds as screening heuristics. Similar descendants are correlated, and one mutation can change several things. Recheck across search seeds and isolate a suspected effect before tuning.

The composite score saturates for fast clears. A separate rate comparison divides the fraction of life removed by clear time, or by the full eight seconds for incomplete fights including deaths. The geometric mean of boss and pack rates gives equal weight to proportional changes in each. Survival stays visible separately. Rate flags use the same three-seed band and their own founder medians. A zero reference makes the comparison unavailable. Neither ranking estimates a population share.

The one-skill comparisons replace each optional active skill on the top and bottom validated bars with each unused unlocked alternative. The bar slot stays fixed. Each side uses the active rotation on the same five held-out seeds (search seed plus 4 to 8) with the same gear and route. A positive median delta favors the replacement. Inspect swaps[].deltas to see whether the direction repeats. A positive result is a lead for testing across other builds. A full bar without a spare has no legal swap.
