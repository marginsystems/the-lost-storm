import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ECHO_LANGUAGES } from '../../sim/echo-language.ts';
import { COMPANY_CAST } from '../../sim/echo-lines.ts';
import { loadLocale } from './load-locale.ts';
import { LOCALE_IDS } from './locales.ts';

void test('every Echo voice matches its translated caption, including the secret', async (): Promise<void> => {
  const packs = await Promise.all(LOCALE_IDS.filter((id) => id !== 'en').map(loadLocale));
  for (const pack of packs) {
    const id = pack.id;
    const voices = ECHO_LANGUAGES.get(id);
    assert.ok(voices, id);
    for (const label of ['{tactic} · {count}', '{enemy} · {zone}', 'Teamwork', 'Focus fire', 'Split targets', 'Flexible', 'Recent memories', 'Victory', 'Narrow escape', 'Defeat', 'Echoes', 'Back to equipment', 'Return to bag', 'Equip', 'Swap', 'After equipping', 'After returning to bag', '{name} · {words}', '{kills} kills · {damage} damage dealt', '{xp} / {needed} XP']) {
      assert.ok(pack.ui.has(label), `${id} ${label}`);
    }
    for (const member of COMPANY_CAST) {
      assert.ok(pack.ui.has(member.name), id);
      for (const source of Object.values(member.words)) {
        const words = voices.get(source);
        assert.ok(words !== undefined && words.length > 0, `${id} ${source}`);
        assert.notEqual(words, source);
        assert.equal(words, pack.ui.get(source));
      }
    }
  }
});
