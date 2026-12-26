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

Spell Strike and Firewheel cover part of the gap between the character's ordinary noncritical damage and a level-based target from levels 11 through 20. Spell Strike covers 90% of the gap to 113 damage per level above 10, capped at 1,130. The target covers the entire cast. For a 50% echo, divide the target by 1.5 before calculating the bonus. A higher weapon roll still helps, and a strong hit already above the target gets no bonus. Firewheel uses 65% weapon damage and covers 80% of the gap to 55 per level above 10, capped at 550 per turn. Its held Echoes bonus is already in the ordinary hit.

A same-source burn refresh restores its duration and retains the stronger tick without postponing the next one. Quarrel and Heavy Quarrel keep a full primary bolt. Independent side bolts deal 15% each. Shared fan bolts retain their shared hit list. No item rolls change.

Millwheel, Whirling Cleave and Quarrel use a shortfall share that scales with equipped Stormtouched powers. Each of the first three powers provides one third of the 90% share. The share is also limited by the fraction of the first eligible level's skill points the player has spent. Empty trees gain nothing. Full investment takes 30 points for Millwheel and 20 for the other two. Temporary empowers have no power family and do not contribute. The target for each attack is the smaller of its per-level allowance and its limit, divided by the expected number of full hits including Echoes.

Millwheel also checks expected channel damage per second above level 32. The target increases by 900 per level to 16,200. Multiplying it by the base turn interval and dividing by attack speed and the expected critical multiplier gives an equivalent noncritical hit. Use the larger of the two targets so the same gap is covered only once. Momentum and temporary increases to turn rate remain additional rewards. When either base damage or expected throughput rises, the uncovered portion of the gap preserves an upgrade benefit.

### Sustained attack damage

The two optional rules in `data/skills.json` apply to the final form of an attack after weapon, tree and power modifiers. They use the mean hit including expected critical damage, multiplied by the expected Echoes contribution. A held Echoes bonus already in the weapon coefficient counts once.

For a discrete attack the reference period is the longer of its unmodified-speed animation and its resolved cooldown. Speed remains a separate reward. Two speeds that both need twelve simulation ticks should deal the same damage per shot. Combos, charging and chain jumps scale the resolved hit normally. A channel carries fractional time between pulses, so its period uses the actual interval divided by attack speed. Momentum can still accelerate it further.

`dpsSupport` converts a target rate into a normal hit using that period. With a weapon, three permanent powers and enough points spent, 85% of any shortfall is added to both ends of the flat damage range. Partial investment scales the share down. If the attack also qualifies for the earlier hit allowance, only the larger bonus applies.

| Attack | Begins above level | Target gain per level | Maximum target |
|---|---:|---:|---:|
| Cleave | 10 | 300 | 3,000 |
| Heaving Cleave | 10 | 180 | 1,800 |
| Millwheel | 15 | 380 | 1,900 |
| Spell Strike | 25 | 1,120 | 28,000 |
| Heavy Quarrel | 30 | 800 | 16,000 |
| Firewheel | 30 | 825 | 16,500 |

`dpsFalloff` measures the rate after support. Above the threshold, only the excess earns the listed fraction. For example, a rate of 12,000 against a threshold of 9,800 with 15% retained gives 10,130. The same scale applies to the weapon coefficient and flat damage, preserving their proportions. Thresholds interpolate linearly between the early and base levels, stay constant below the first point and grow above the base level by the level ratio raised to the listed power.

| Attack | Early threshold at level 20 | Base level | Base threshold | Power | Excess retained |
|---|---:|---:|---:|---:|---:|
| Cleave | — | 36 | 5,500 | 4 | 12% |
| Whirling Cleave | 1,800 | 36 | 3,200 | 4 | 12% |
| Millwheel | 1,900 | 36 | 9,800 | 2 | 15% |
| Firewheel | 2,400 | 36 | 11,000 | 2 | 15% |
| Fanned Quarrel | — | 20 | 2,500 | 2.4 | 18% |
| Ghost Wave | — | 20 | 1,000 | 3 | 15% |

Count a cast's main hit, the damage shares of any follow-ups and the share of an extra echo once each. Ghost Wave's five returning waves add 1.17 hits. A 2.8 second cast with a 3,200 expected hit would deliver 2,480 damage per second on a target caught by all six waves. At level 20 that becomes 1,222 per second. A cast already below the threshold keeps its full damage.

Whirling Cleave with damaging on-hit spells also has a combined rate threshold (`withHitCasts`). Start with its direct rate after falloff. For each unrestricted on-hit spell from equipped powers, allocated nodes or sworn vows, add one expected spell hit divided by the longer of its trigger cooldown and the time needed to reach its hit count against one enemy. An echo counts as another contact for this calculation. Use the resolved spell's weapon share and the unmodified attack period. This is a reference rate before crowd size, attack speed, burns or additional triggered chains.

The combined threshold is 9,600 through level 36, then grows with the level ratio raised to 2.4. Keep 12% of the excess and apply the resulting factor once to the swing and its on-hit spells. Manual casts, trigger counts, cooldowns and control effects stay the same. Powers triggered on use of a blink land at the actual destination, including when the blink stops short.

Successfully equipping or removing an item interrupts an attack using a gear-dependent allowance or falloff during a pending turn, windup or channel. It preserves recovery time. This prevents a bonus calculated with one piece of gear from being used with the next.

Each new turn uses the damage resolved for the current stats when the same form is still in its slot. This includes temporary bonuses gained during the previous turn. The opening attack still sets the channel's cost, reach and behavior.

The rates above describe the direct hit. When a momentum channel triggers another spell on a hit or pulse, use a reference turn against one enemy at zero momentum. Count one hit or pulse per turn. Multiply the speed-adjusted interval by the required count and take the longer of this period and the trigger cooldown. Scale the spell's weapon and flat damage by that period divided by the resolved spell cooldown, up to full damage. A spell with no cooldown keeps its full damage. The reference stays fixed as momentum and crowd size increase, so faster turns and hitting more enemies can still reward the player with more casts. Trigger counts, control effects and manual casts are unchanged.

At 1.6 attack speed Millwheel takes 0.2 seconds per turn before momentum. A Thunderclap every third pulse gets 0.6 / 4 of its usual direct damage. Forked has its own 0.6 second cooldown, so its Forkline gets 0.6 / 0.9. Both examples assume unmodified spell cooldowns.

Heavy Quarrel reaches full charge after 0.48 seconds with a 1.6× radius. Its 0.8 second cooldown starts with the windup. After the 0.36 second recovery, a full shot takes 0.84 seconds from start to ready. For a button hold of `t` seconds the bolt fires at `s = min(0.48, max(0.12, t))` before tick rounding. The windup sets the earliest release and a full charge fires automatically. The damage multiplier per second is `(1 + 1.4 × s / 0.48) / max(0.8, s + 0.36)`. Full charge gives the best sustained damage in that model. A full bolt still deals 2.4 times the base hit.

Heavy Quarrel's support uses the uncharged rate and the 0.8 second reference period. At level 50 the target corresponds to 12,800 expected damage per shot including critical hits and echoes. A fully invested character closes 85% of the gap before the charge multiplier. A shot already above the target stays unchanged.

## Why the cost scales

The first turn costs four mana. Each later turn pays and refunds in proportion to its scheduled interval divided by the base interval. At 0.32 seconds, sustained empty spins spend 12.5 mana per second. Contact returns 1.875 per second and killing every turn returns another 3.125. Even with five mana per second regeneration, that leaves 2.5 per second net drain. Unbroken Rhythm reduces the base cost by 20%. Skill resolution rounds 3.2 to three before computing the refund multiplier of 3/4. With a kill and capped regeneration the return is 2.8 per turn, leaving 0.2 drain. External grants such as flasks, other triggered powers and level-ups are separate. Gear rolls are unchanged.

The hero has a shared attack recovery pool of 5% of maximum life, initially full, replenished in one second. Exhausted requests are discarded. A one-second observation starting with full credit can see nearly two allowances. Passive regeneration and flasks remain independent.

## Formal scope

Balance.lean proves a capped pool bound for any finite request sequence, a finite paid-turn bound given strictly positive discrete drain, and preservation of the drain inequality under positive integer scaling. Balance.tla checks both standard and discounted turns at the shipped base interval in hundredths of a mana and hundredths of a life point for a 100-life hero. model.ts generates the constants from the live content. TLC explores misses, hits and killing turns with maximum permitted regeneration, and empty, full and twelve-target recovery requests. Weak fairness rules out indefinite stuttering while a pulse is affordable. A violating trace identifies the failing state. These are abstractions. Frame rounding, startup, changing speed and contact geometry are exercised by stepWorld. Neither formal tool proves the TypeScript implementation equivalent or judges whether a fight is enjoyable.

## Search for unusually strong and weak combinations

Use **Actions → Balance Lab → Run workflow**. Choose a seed, hero level, round count and builds per round. The job summary ranks the candidates. Download the balance-search artifact of a level for the full routes, rolled gear, lineages and combat logs. Pull requests and pushes to main touching game data, the simulator, search tools, Balance specifications or the workflow run the same search at levels 20, 36, 50 and 80, side by side on one machine. Each search plays the fights of a round on every core, and the results do not depend on how many cores there are. A change to only translations, the changelog, sounds, light bakes or simulator tests does not start it, because the search never loads those files; `tools/affected.balance.test.ts` fails if it ever does. A newer push to a pull request cancels the search it replaces. A flagged build calls for review. A simulator error fails the job. No player data or learned checkpoint is needed.

From the root of a clean checkout with dependencies installed, run the default level-20 search or choose a budget and output folder.

```sh
node tools/balance/search.ts
node tools/balance/search.ts 31415 50 8 24 simulate-out/my-search
```

An optional sixth argument starts from a saved group and keeps one primary form throughout mutation. For example, to search Heavy Quarrel, save a JSON object with `"primary": "quarrel_heave"` and a `founders` array of 12 different level-50 `history[i].candidate` objects from a search report. Each must resolve to Heavy Quarrel and have a legal route, a full equipment set and three powered items. The array length must match the width. The control panel still includes all weapon groups. The output includes a copy of `focus.json` for replay.

```sh
node tools/balance/search.ts 31415 50 4 12 simulate-out/heavy focus.json
```

Arguments in order are seed, level, rounds, width and output directory. Default values are 31415, 20, 4, 12 and simulate-out/search. The manual workflow defaults to 8 rounds of 24. The search evaluates up to width × (1 + rounds) unique builds before confirmation. Large budgets take longer and can exceed the workflow time limit. For a replay, check out the same commit and use the command in summary.md. Use a new folder for each run you want to retain.

Each founder spends its available level points and fills its active bar from unlocked abilities. Founders cycle through weapon groups. Three legendary slots and four rare slots keep the item budget comparable. The reference weapon in build.weapon selects a group. The actual rolled weapon is gear.weapon. Each generation takes parents from both ends of the score and progress-rate rankings, counting a parent only once. Descendants reroll items and affixes, move legendary slots, change individual skills or passives, regrow part of the tree, or combine equipment and build changes. Duplicate candidates are skipped.

Each candidate faces a level-scaled Colossus and six Brutes in separate eight-second trials. Training uses the search seed and offsets +9 and +10. Each encounter selects the highest median score from primary attacks and a rotating skill bar, each with or without dodging, plus a fifth sustained primary tactic. The first four tactics release held skills after 1.2 seconds at the next steering update. The sustained tactic keeps steering momentum channels until the game stops them or boss evasion interrupts them. It uses the ordinary primary behavior for other skills. Candidates and controls use the same choices. Dodging aims five units away from the closest enemy at the start of each eight-action cycle if available. The pilot waits for an attack or turn already in progress and advances on a cast or a rejected command. Steering updates every four frames.

Progress rate divides the fraction of original enemy life removed by clear time. Incomplete fights and deaths use the full time limit. The encounter score is `log1p(rate × time limit) × (1 + 0.25 × remaining life fraction)`. Successful fast clears continue to earn points, while doing no damage earns zero. Scores are averaged across both encounters. The separate combined rate is the geometric mean of single-target and pack rates. It excludes the survival bonus.

Every build replays the selected plans on offsets +1, +2 and +3 and then +11, +12 and +13. Each seed compares candidates with the same 32 reference builds at that level. A separate fixed draw gives eight builds per weapon group under the usual point and gear budgets. If the search seed equals the fixed panel draw seed, only the search draw switches to the high-bit counterpart. The panel trains its plans on a reserved seed and two offsets outside the search seed range. It then fights on the same validation seeds as the candidates. The panel never breeds. The JSON retains all reference loadouts, plans and validation fights, as well as initial founder medians for checking drift. Changing the width or the search population cannot move the reference builds. A strong flag requires all three ratios above 1.30. A weak flag requires all three below 0.70. A zero rate reference makes that comparison unavailable. Single-target and pack pace are checked independently, so speed in one cannot hide a weakness in the other. Survival compares the fraction of hero life remaining to the median using a 30 percentage point band. Each reported repeated alert must pass the same test in the same direction on all six seeds.

The second set also tests The First to Stop for up to 60 seconds and three separated pairs of Squall Drakes for 20 seconds. The boss normally appears at level 36, so the workflow includes a level-36 run. Other levels are scaled stress tests. The boss pilot uses the arena flask policy and starter flasks with waypoint refills disabled. It reacts to a visible life-strike nova after 350 ms, releasing held attacks and aiming for a walkable spot outside the blast radius. Outside the blast, the pilot keeps in-range stationary attacks and prevents a chase back into the warning. Ranged groups seek eight metres between their centres, keeping the most separated available spot on a constrained floor. Core training and validation keep the original eight-second rules.

The extended encounters reuse the single-target and pack plans respectively. They report clears, deaths, surviving timeouts, progress and total incoming damage in units of maximum life before healing. A fight that kills both sides counts as both a clear and a death. Remaining life alone can conceal repeated incoming hits. Extended fights do not affect the ranking, breeding or six-seed flags. They do not model optimal human play, support value or PvP.

In search.json, history[ID] records gear, passives, bar, parent and training fights. Validation entries include initial results, per-encounter diagnostics, retest results and confirmed alerts. The table names skills actually cast. Triggered effects can also contribute damage. A parent delta is the median paired change in raw score, which can differ from the displayed ratio. Related descendants are correlated. Compare family counts and paired replays of the same loadout before tuning. The frequencies do not estimate player prevalence.

The one-skill comparisons replace each optional active skill on the top and bottom validated bars with each unused unlocked alternative. The bar slot stays fixed. Each side uses the active rotation on the same five held-out seeds (search seed plus 4 to 8) with the same gear and route. A positive median delta favors the replacement. Inspect swaps[].deltas to see whether the direction repeats. A positive result is a lead for testing across other builds. A full bar without a spare has no legal swap.
