import { fields, items, numeric, text } from '../sim/content/read.ts';

const ALIGNMENT = { framesPerSecond: 100, splitFrames: 7, firstPart: 0.58, endTolerance: 5 } as const;
const PHONES: ReadonlyMap<string, string> = new Map([
  ['SIL', '_'], ['+SPN+', '_'], ['+NSN+', '_'],
  ['B', 'b'], ['M', 'b'], ['P', 'b'],
  ['F', 'f'], ['V', 'f'],
  ['DH', 't'], ['TH', 't'],
  ['S', 's'], ['Z', 's'],
  ['SH', 'h'], ['CH', 'h'], ['JH', 'h'], ['ZH', 'h'],
  ['L', 'l'], ['T', 'n'], ['D', 'n'], ['N', 'n'],
  ['K', 'g'], ['G', 'g'], ['NG', 'g'], ['HH', 'g'],
  ['R', 'r'], ['ER', 'r'],
  ['W', 'u'], ['UW', 'u'], ['UH', 'u'],
  ['OW', 'o'], ['AO', 'o'],
  ['IH', 'i'], ['IY', 'i'], ['Y', 'i'],
  ['EY', 'e'], ['EH', 'e'],
  ['AA', 'a'], ['AE', 'a'], ['AH', 'x'],
  ['AW', 'au'], ['AY', 'ai'], ['OY', 'oi'],
]);

interface Cue {
  readonly key: string;
  frames: number;
}

export function transcript(raw: string): string {
  const words = raw.toLowerCase().replaceAll('’', "'").replace(/[.,:!?]/gu, ' ').replace(/'(?=\s|$)/gu, '').trim().replace(/\s+/gu, ' ');
  if (!/^[a-z]+(?:[ '][a-z]+)*$/u.test(words)) throw new Error('Normalize the script to spoken English words before aligning');
  return words;
}

export function alignMouth(raw: unknown, script: string): string {
  const result = fields(raw, 'alignment');
  const frames = Math.round(numeric(result, 'd', 'alignment') * ALIGNMENT.framesPerSecond);
  const words: string[] = [];
  const cues: Cue[] = [];
  const add = (key: string, duration: number): void => {
    const previous = cues.at(-1);
    if (previous?.key === key) previous.frames += duration;
    else cues.push({ key, frames: duration });
  };
  let cursor = 0;
  for (const entry of items(result['w'], 'words')) {
    const word = fields(entry, 'word');
    const spelling = text(word, 't', 'word');
    if (!spelling.startsWith('<') && !spelling.startsWith('[')) words.push(spelling.replace(/\(\d+\)$/u, ''));
    for (const sound of items(word['w'], 'phones')) {
      const phone = fields(sound, 'phone');
      const name = text(phone, 't', 'phone');
      const start = Math.round(numeric(phone, 'b', 'phone') * ALIGNMENT.framesPerSecond);
      const duration = Math.round(numeric(phone, 'd', 'phone') * ALIGNMENT.framesPerSecond);
      const keys = PHONES.get(name);
      if (keys === undefined) throw new Error(`Unmapped phone ${name}`);
      if (start !== cursor || duration <= 0) throw new Error(`Discontinuous alignment at frame ${cursor}`);
      if (keys.length > 1 && duration >= ALIGNMENT.splitFrames) {
        const split = Math.round(duration * ALIGNMENT.firstPart);
        add(keys.charAt(0), split);
        add(keys.charAt(1), duration - split);
      } else add(keys.charAt(0), duration);
      cursor += duration;
    }
  }
  if (words.join(' ') !== script || !cues.some((cue: Cue): boolean => cue.key !== '_') || Math.abs(frames - cursor) > ALIGNMENT.endTolerance) throw new Error('Incomplete alignment');
  return cues.map((cue: Cue): string => cue.key + String(cue.frames)).join('');
}
