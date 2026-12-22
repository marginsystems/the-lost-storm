import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dummy, offset, run, cast, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { played, roundTrip } from '../../test/save-support.ts';
import { companyCopy } from '../company.ts';
import { applyHit, kill, offenceOf } from '../world/combat.ts';
import { joinParty } from '../world/party-join.ts';
import { readTeam, teamHit, teamHurt, teamVictory, teamScore, teamDefeat } from './echo-team.ts';

void test('live Echo strikes train the participants once and keep the two parties separate', (): void => {
  const w = shapeArena(['echo_company']);
  const friend = joinParty(w, null, offset(0, 1));
  const enemy = dummy(w, offset(4, 0));
  cast(w, 0, offset(3, 0));
  run(w, 4);
  enemy.life = 1;
  applyHit(w, offenceOf(w.player), enemy, shapeSkill('cleave'), { x: 1, z: 0 });
  assert.equal(enemy.alive, false);
  for (const member of w.player.company) {
    const team = must(member.team, member.id);
    assert.ok(team.pairs.length > 0 && team.pairs.every((pair) => pair.ally !== member.id && pair.samples === 1));
    assert.equal(team.events.length, 0);
  }
  assert.ok(friend.company.every((member) => member.team === undefined));
});

void test('only participants remember losses and a later win resolves the danger in that zone', (): void => {
  const w = shapeArena(['echo_company']);
  const hero = w.player;
  const ash = must(hero.company[0], 'Ash');
  const pip = must(hero.company[1], 'Pip');
  const enemy = dummy(w, offset(4, 0));
  teamHit(w, hero, enemy, ash, hero.pos, 100);
  teamHit(w, hero, enemy, pip, offset(6, 0), 100);
  kill(w, hero, { x: 1, z: 0 }, enemy.id);
  teamDefeat(w, enemy, hero);
  const save = played();
  save.player.company = companyCopy(hero.company);
  const restored = roundTrip(save).company;
  const team = must(restored[0]?.team, 'remembered loss');
  assert.deepEqual(team, ash.team);
  assert.notEqual(team, ash.team);
  assert.equal(team.events.length, 1);
  assert.equal(team.events[0]?.result, 'loss');
  assert.equal(restored[2]?.team, undefined);
  assert.ok(must(team.pairs[0], 'Pip').together < 0);
  const next = shapeArena(['echo_company']);
  next.player.company = [...restored];
  const rival = dummy(next, offset(4, 0));
  assert.ok(teamScore(team, next, [], rival, next.player.pos, 1, 1) > teamScore(team, next, [], rival, next.player.pos, 1, 0));
  next.zone = must(next.content.zones.get('hideout'), 'hideout');
  assert.equal(teamScore(team, next, [], rival, next.player.pos, 1, 1), 0);
  next.zone = w.zone;
  const ally = must(next.player.company[0], 'Ash');
  teamHit(next, next.player, rival, ally, next.player.pos, 90);
  teamVictory(rival, next.player, ally);
  const won = must(ally.team, 'rematch');
  assert.deepEqual(won.events.map((event) => event.result), ['victory', 'loss']);
  assert.equal(teamScore(won, next, [], rival, next.player.pos, 1, 1), 0);
});

void test('narrow escapes are bounded and stale hits do not count as cooperation', (): void => {
  const w = shapeArena(['echo_company']);
  const hero = w.player;
  const ash = must(hero.company[0], 'Ash');
  const pip = must(hero.company[1], 'Pip');
  for (let i = 0; i < 16; i++) {
    const enemy = dummy(w, offset(4, 0));
    teamHit(w, hero, enemy, ash, hero.pos, 100);
    w.time += 5;
    teamHit(w, hero, enemy, pip, hero.pos, 100);
    hero.life = 1;
    teamHurt(w, enemy, hero, 100);
    teamVictory(enemy, hero, ash);
    assert.equal(ash.team, undefined);
    teamVictory(enemy, hero, pip);
    w.time += 5;
  }
  const team = must(pip.team, 'Pip');
  assert.equal(team.events.length, 12);
  assert.equal(team.events[0]?.result, 'narrow');
  assert.equal(team.pairs.length, 0);
  assert.equal(readTeam({ pairs: [{ ally: 'pip', samples: 1, together: 1, apart: 0, angle: 1 }], events: [null] }, 'pip'), undefined);
  assert.deepEqual(readTeam({ ...team, pairs: [{ ally: 'ash', samples: 1, together: Infinity, apart: 1, angle: 0 }] }, 'pip'), team);
});

void test('late arrivals only learn from damage after they join', (): void => {
  const w = shapeArena(['echo_company']);
  const hero = w.player;
  const ash = must(hero.company[0], 'Ash');
  const pip = must(hero.company[1], 'Pip');
  const enemy = dummy(w, offset(4, 0));
  teamHit(w, hero, enemy, ash, hero.pos, 1);
  hero.life = 1;
  teamHurt(w, enemy, hero, hero.maxLife - 1);
  teamHit(w, hero, enemy, pip, hero.pos, 1);
  teamVictory(enemy, hero, ash);
  teamVictory(enemy, hero, pip);
  assert.equal(ash.team?.events[0]?.result, 'narrow');
  assert.equal(pip.team?.events.length, 0);
  assert.ok(must(ash.team.pairs[0], 'Pip').together < must(pip.team.pairs[0], 'Ash').together);
});
