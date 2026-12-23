import { writeFileSync } from 'node:fs';
const R = process.env.REPO ?? '/home/user/the-lost-storm';
const { createBot, botPlay, botTravelTo, botShop, botFight, botWalkTo } = await import(R + '/sim/bot.ts');
const { loadContent } = await import(R + '/sim/content/content.ts');
const { createWorld } = await import(R + '/sim/world/create.ts');
const { enterZone } = await import(R + '/sim/world/zones.ts');
const { createMeter, readMeter } = await import(R + '/sim/measure.ts');
const { anyUpgradeReady } = await import(R + '/sim/world/flask-tiers.ts');
const { sellPrice } = await import(R + '/sim/world/trade.ts');
const { powerOf, scoreOf } = await import(R + '/sim/bot-plan.ts');
const { planFor, POLICIES } = await import(R + '/tools/simulate-policies.ts');
const { CONTENT, farm, playOpening } = await import(R + '/tools/simulate-run.ts');
const cave = await import(process.env.CAVE ?? './cave.ts');
const C: any = CONTENT;
export function road(hero: string, skillName: string, buildName: string, seed: number, limitMinutes: number): any {
  const skill = POLICIES.skills.get(skillName); const build = POLICIES.builds.get(buildName);
  const world: any = createWorld(C, { seed, save: null, opening: true, hero });
  const wall = Date.now(); const out: any[] = []; const push = out.push.bind(out); (out as any).push = (...xs: any[]) => { for (const x of xs) if (process.env.LOG && ['at','gate','enter','stuck','death','milestone','zone'].includes(x.kind)) process.stderr.write(((Date.now() - wall) / 1000).toFixed(1) + ' ' + JSON.stringify(x) + '\n'); return push(...xs); }; const meter = createMeter(world, POLICIES.milestones);
  const plan = planFor(skill, build);
  const first = new Map<number, any>(); const spawnAt = new Map<number, any>();
  let last: any = { ...world.player.equipped }; let lastGold = world.player.gold; let level = 1; let sold = 0; const seen = new Set<number>();
  let fight: any = null;
  const watch = (events: any[]): void => {
    out.push(...readMeter(world, meter, events));
    const p = world.player; const t = world.time - meter.origin;
    for (const e of events) {
      if (e.type === 'damage' && e.sourceId === p.id && e.targetTeam !== 'player') { const m = world.monsters.find((x: any) => x.id === e.targetId); if (m && !first.has(m.id)) first.set(m.id, { t, id: m.def.id, rank: m.def.rank?.id ?? 'normal', lead: !!m.def.rank?.leader, boss: m.def.boss !== null, level: m.level }); 
        if (e.killed && first.has(e.targetId)) { const f = first.get(e.targetId); out.push({ kind: 'ttk', t, s: t - f.t, foe: f.id, rank: f.rank, lead: f.lead, boss: f.boss, foeLevel: f.level, hero: p.level }); } }
      if ((e.type === 'damage' && (e.targetId === p.id || e.sourceId === p.id))) { if (fight === null || t - fight.last > 4) { if (fight) out.push(fight); fight = { kind: 'scrap', t, last: t, lost: 0, kills: 0, hero: p.level, zone: world.zone.id, died: false }; } fight.last = t; if (e.targetId === p.id) fight.lost += e.amount / p.maxLife; else if (e.killed) fight.kills += 1; }
      if (e.type === 'death' && e.actorId === p.id && fight) fight.died = true;
      if (e.type === 'drop' && e.ground.content.kind === 'item' && !seen.has(e.ground.content.item.uid)) { seen.add(e.ground.content.item.uid); out.push({ kind: 'worth', t, gold: sellPrice(C, e.ground.content.item), slot: C.itemBases.get(e.ground.content.item.base)?.slot ?? 'none', rarity: e.ground.content.item.rarity, hero: p.level }); }
    }
    for (const slot of Object.keys(p.equipped)) if (p.equipped[slot] !== last[slot]) {
      const item = p.equipped[slot]; if (item) { const a = scoreOf(powerOf(C, p.level, { ...p.equipped, [slot]: last[slot] }, p.allocated, plan.focus, p.changes), plan.weights); const b = scoreOf(powerOf(C, p.level, p.equipped, p.allocated, plan.focus, p.changes), plan.weights);
        out.push({ kind: 'upgrade', t, slot, base: item.base, rarity: item.rarity, itemLevel: item.level, hero: p.level, gain: a > 0 ? b / a - 1 : 9, filled: last[slot] === null }); }
      last[slot] = item; }
    if (p.level !== level) { level = p.level; out.push({ kind: 'at', t, level, gold: p.gold, life: p.maxLife, zone: world.zone.id }); }
  };
  const bot: any = createBot(world, skill.habits, watch, plan);
  const end = limitMinutes * 60;
  const done = (): boolean => world.player.level >= 20 || world.time - meter.origin >= end;
  playOpening(bot, skill); const rep = botPlay(bot);
  if (rep.stuck) out.push({ kind: 'stuck', t: world.time, at: rep.stuck });
  while (!done() && world.player.level < 8) { const goal = world.player.level + 1; if (!farm(bot, end, true, () => world.player.level >= goal)) break; }
  if (!done()) { botTravelTo(bot, 'hideout'); botShop(bot); const r = botPlay(bot); out.push({ kind: 'gate', t: world.time - meter.origin, level: world.player.level, stuck: r.stuck, flags: world.player.flags.keeper_defeated ?? null }); }
  let shopLevel = 0;
  let enteredDeaths = 0; let retreat = false;
  cave.hooks.leave = (b: any): boolean => { if (bot.deaths - enteredDeaths >= 5) { retreat = true; return true; } if (world.player.level !== shopLevel && anyUpgradeReady(C, world.player)) { shopLevel = world.player.level; return true; } return false; };
  const order = ['under_hall', 'under_hall_2', 'under_hall_3', 'lava_depths'];
  let at = 0;
  while (!done()) {
    const zone = C.zones.get(order[Math.min(at, 3)]);
    out.push({ kind: 'enter', t: world.time - meter.origin, zone: zone.id, level: world.player.level });
    enteredDeaths = bot.deaths; retreat = false;
    const r = cave.sweepZone(bot, { zone, tally: cave.emptyTally(), skill: skillName, stopWhenClear: true }, meter.origin + end);
    if (r.farEndMinutes !== null || r.clearMinutes !== null) at += 1;
    if (done()) break;
    enterZone(world, C.zones.get('hideout'), { type: 'start' }); botShop(bot);
    if (retreat) { out.push({ kind: 'retreat', t: world.time - meter.origin, zone: zone.id, level: world.player.level }); const goal = world.player.level + 1; farm(bot, meter.origin + end, true, () => world.player.level >= goal); }
  }
  if (fight) out.push(fight);
  return { hero, skill: skillName, build: buildName, seed, level: world.player.level, minutes: (world.time - meter.origin) / 60, out: out.filter((m) => m.kind !== 'hit') , end: world.player.equipped };
}
const [hero, skill, build, seed, minutes, file] = process.argv.slice(2);
writeFileSync(file!, JSON.stringify(road(hero!, skill!, build!, Number(seed), Number(minutes))));
