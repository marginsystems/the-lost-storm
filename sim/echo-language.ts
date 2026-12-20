import de from '../data/locales/de.json' with { type: 'json' };
import es from '../data/locales/es.json' with { type: 'json' };
import fr from '../data/locales/fr.json' with { type: 'json' };
import ja from '../data/locales/ja.json' with { type: 'json' };
import ko from '../data/locales/ko.json' with { type: 'json' };
import pt from '../data/locales/pt.json' with { type: 'json' };
import ru from '../data/locales/ru.json' with { type: 'json' };
import tr from '../data/locales/tr.json' with { type: 'json' };
import zh from '../data/locales/zh.json' with { type: 'json' };
import { COMPANY_CAST } from './echo-lines.ts';

function cues(ui: Readonly<Record<string, unknown>>): ReadonlyMap<string, string> {
  const lines: Map<string, string> = new Map();
  for (const member of COMPANY_CAST) {
    for (const source of Object.values(member.words)) {
      const words: unknown = ui[source];
      if (typeof words === 'string' && words.trim().length > 0) lines.set(source, words);
    }
  }
  return lines;
}

export const ECHO_LANGUAGES: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map([
  ['de', cues(de.ui)],
  ['es', cues(es.ui)],
  ['fr', cues(fr.ui)],
  ['ja', cues(ja.ui)],
  ['ko', cues(ko.ui)],
  ['pt', cues(pt.ui)],
  ['ru', cues(ru.ui)],
  ['tr', cues(tr.ui)],
  ['zh', cues(zh.ui)],
]);
