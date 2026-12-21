import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef, StatBlock } from '../../sim/content/types.ts';
import { affixValue, emptyEquipment, generateItem, itemMods } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import { applyMods, computeStats, expectedHit, resolveSkill } from '../../sim/stats.ts';
import { emptyArena } from '../../sim/rl/arena.ts';
import { readyBuild } from '../../sim/rl/build-hero.ts';
import { DUEL_KIT } from '../../sim/rl/kit.ts';
import { treeBuildFor } from '../../sim/rl/tree-build.ts';
import { stepWorld } from '../../sim/world/step.ts';
import { place } from '../../test/arena-support.ts';
import { faceAt } from '../../test/facing-support.ts';
import { SHAPE_DT } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { channel } from './channel.ts';
import type { Sample } from './channel.ts';

const content = loadContent();
const top: number = content.player.xp.maxLevel;
const dir: string = process.argv[2] ?? 'simulate-out/balance';
mkdirSync(dir, { recursive: true });
const issues: string[] = [];
const wheel: string = 'cleave_millwheel';

function check(values: readonly number[], key: string): void {
  if (!values.every((n: number): boolean => Number.isFinite(n) && n >= 0)) issues.push(key);
}

function stats(block: StatBlock, key: string): void {
  check([block.maxLife, block.maxMana, block.manaRegen, block.attackSpeed, block.damageMin, block.damageMax], key);
  if (!Object.values(block).every(Number.isFinite) || block.maxLife <= 0 || block.damageMin > block.damageMax) issues.push(key);
}

function inventory(): void {
  const rng = createRng(7);
  const rows: string[] = [];
  for (const level of [1, top]) {
    const base = computeStats(content, level, emptyEquipment(), []);
    for (const item of content.itemBases.values()) {
      const at: number = Math.max(item.minLevel, level);
      const rolled = must(generateItem(content, rng, 1, at, item.id, DUEL_KIT.rareRarity), item.id);
      const mods = itemMods(content, rolled);
      stats(applyMods(computeStats(content, at, emptyEquipment(), []), mods), item.id);
      rows.push(JSON.stringify({ item: rolled, mods }));
    }
    for (const affix of content.affixes.values()) {
      const at: number = Math.max(affix.minLevel, level);
      for (const raw of [affix.min, affix.max]) {
        const value: number = affixValue(affix, at, 1, raw);
        stats(applyMods(computeStats(content, at, emptyEquipment(), []), [{ stat: affix.stat, op: affix.op, value }]), affix.id);
        rows.push(JSON.stringify({ affix: affix.id, at, raw, value }));
      }
    }
    for (const node of content.skillTree) stats(applyMods(base, node.statMods), node.id);
  }
  writeFileSync(join(dir, 'gear.jsonl'), rows.join('\n'));
}

function catalog(): void {
  const rows: string[] = ['base,source,result,cost,cooldown,leech,flat,hit'];
  const baseStats = computeStats(content, 1, emptyEquipment(), []);
  function record(id: string, source: string, skill: SkillDef): void {
    const values: number[] = [skill.manaCost, skill.cooldown, skill.leech, skill.lifeOnHit, expectedHit(baseStats, skill)];
    check(values, id + '/' + source);
    if (skill.momentum?.timedRegenLimit !== undefined) {
      const m = skill.momentum;
      if (skill.press?.type !== 'channel' || skill.manaCost <= m.manaPerHit + (m.manaOnKill ?? 0) + skill.momentum.timedRegenLimit * skill.press.interval) issues.push('self-funding ' + id + '/' + source);
    }
    rows.push([id, source, skill.id, ...values].join(','));
  }
  for (const skill of content.skills.values()) {
    record(skill.id, 'base', resolveSkill(content, skill, []));
    for (const node of content.skillTree) record(skill.id, node.id, resolveSkill(content, skill, [node.id]));
    for (const item of content.itemBases.values()) {
      if (item.power !== null) record(skill.id, item.id, resolveSkill(content, skill, [], [item.power]));
    }
  }
  writeFileSync(join(dir, 'skills.csv'), rows.join('\n'));
}

function fights(): void {
  const rows: string[] = [];
  let seed: number = 0;
  const monsters = [...content.monsters.keys()];
  const ordinary = must([...content.monsters.values()].find((m): boolean => m.boss === null), 'ordinary monster');
  const cases = [...monsters.map((id: string) => ({ id, mods: new Array<string>() })), ...[...content.monsterMods.keys()].map((mod: string) => ({ id: ordinary.id, mods: [mod] }))];
  for (const { id, mods } of cases) {
    seed += 1;
    const level: number = 1 + (seed - 1) % top;
    const world = emptyArena(content, seed, level);
    const build = treeBuildFor(content, DUEL_KIT, seed, level);
    readyBuild(world, build, DUEL_KIT, seed, level);
    const hero = world.player;
    const mob = place(world, id, { x: hero.pos.x + 1.4, z: hero.pos.z }, mods);
    faceAt(hero, mob.pos);
    let hits: number = 0;
    let damage: number = 0;
    let frames: number = 0;
    while (hero.alive && mob.alive && frames < 6 / SHAPE_DT) {
      const slot: number = Math.floor(frames / 30) % (1 + build.skills.length);
      const events = stepWorld(world, frames % 30 === 0 ? [{ type: 'skill', slot, aim: { ...mob.pos }, targetId: mob.id }] : [], SHAPE_DT);
      frames += 1;
      for (const event of events) {
        if (event.type === 'damage' && event.targetId === mob.id) {
          hits += 1;
          damage += event.amount;
        }
      }
      check([hero.mana, hero.maxLife, mob.maxLife, damage], id + '/' + seed);
    }
    stats(hero.stats, id + '/' + seed);
    rows.push(JSON.stringify({ id, mods, seed, level, build, hits, damage, frames, life: hero.life, mana: hero.mana, remaining: mob.life }));
  }
  writeFileSync(join(dir, 'fights.jsonl'), rows.join('\n'));
}

function channels(): void {
  const samples: Sample[] = [];
  for (const skill of content.skills.values()) {
    if (skill.press?.type !== 'channel') continue;
    for (const count of [0, 1, 6, 12]) {
      for (const speed of [1, 1.5, 2]) {
        for (const flat of skill.id === wheel ? [0, 1, 2] : [0]) {
          const result = channel(skill.id, count, speed, flat);
          samples.push(result);
          if (result.violation > 0 || (skill.id === wheel && (result.end !== 'dry' || result.seconds < 5 || result.seconds > 8))) issues.push(JSON.stringify(result));
        }
      }
    }
  }
  writeFileSync(join(dir, 'channels.json'), JSON.stringify(samples, null, 2));
}

inventory();
channels();
fights();
catalog();
writeFileSync(join(dir, 'failures.json'), JSON.stringify(issues, null, 2));
if (issues.length > 0) throw new Error(JSON.stringify(issues.slice(0, 5)));
process.stdout.write('Balance checks passed in ' + dir + '\n');
