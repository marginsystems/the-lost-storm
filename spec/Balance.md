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
- **fights.jsonl** gives the generated legal route, kit weapon, level and seed for each monster and each monster modifier on an ordinary monster. The fixed policy tries a bar slot every half second for up to six seconds. Compare hits, damage and life remaining. Zero hits may reflect positioning or an interrupted action. These are smoke checks for invalid state, not a win-rate target or a full encounter script.
- **channels.json** exercises every channel against zero, one, six and twelve mobile dummies at three speeds. Millwheel also gets isolated +1 and +2 life-on-hit effects. Hero life resets to a quarter each frame to expose healing capacity. Mana is never reset. The first frame exceeding the burst plus refill allowance is recorded in violation. A zero means no violation. The current starter fixture must run dry in five to eight seconds, and the pack regression limits the speed penalty to half a second. These limits are design decisions.

## Why the cost scales

The first turn costs four mana. Each later turn pays and refunds in proportion to its scheduled interval divided by the base interval. At 0.32 seconds, sustained empty spins spend 12.5 mana per second. Contact returns 1.875 per second and killing every turn returns another 3.125. Even with five mana per second regeneration, that leaves 2.5 per second net drain. External grants such as flasks, other triggered powers and level-ups are separate. Gear rolls are unchanged.

The hero has a shared attack recovery pool of 5% of maximum life, initially full, replenished in one second. Exhausted requests are discarded. A one-second observation starting with full credit can see nearly two allowances. Passive regeneration and flasks remain independent.

## Formal scope

Balance.lean proves a capped pool bound for any finite request sequence, a finite paid-turn bound given strictly positive discrete drain, and preservation of the drain inequality under positive integer scaling. Balance.tla checks the shipped base interval in hundredths of a mana and hundredths of a life point for a 100-life hero. model.ts generates the constants from the live content. TLC explores misses, hits and killing turns with maximum permitted regeneration, and empty, full and twelve-target recovery requests. Weak fairness rules out indefinite stuttering while a pulse is affordable. A violating trace identifies the failing state. These are abstractions. Frame rounding, startup, changing speed and contact geometry are exercised by stepWorld. Neither formal tool proves the TypeScript implementation equivalent or judges whether a fight is enjoyable.
