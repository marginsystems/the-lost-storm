export type Said = 'hunt' | 'wear' | 'off' | null;

type Sense = 'hunt' | 'wear' | 'off' | 'own';

type Words = Readonly<Record<Sense, readonly string[]>>;

interface Grammar {
  readonly before: Words;
  readonly after: Words;
  readonly spaced: boolean;
  readonly leads: 'before' | 'after' | 'nearest';
}

interface Heard {
  readonly sense: Sense;
  readonly gap: number;
}

const KANA: RegExp = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const HANGUL: RegExp = /\p{Script=Hangul}/u;
const HAN: RegExp = /\p{Script=Han}/u;
const SENTENCE_END: RegExp = /(?<!\d|(?<!\p{L})(?:lvl?|ni?v|st|sv|ур))[.!?\u2026]+["'\u201d\u00bb)]*(?=\s|$)|[\u3002\uff01\uff1f\n]/giu;
const SENSES: readonly Sense[] = ['own', 'wear', 'off', 'hunt'];
const OWN_REACH = { spelled: 1, unspaced: 5 } as const;

const JAPANESE_WORDS: Words = {
  hunt: ['狩', '探', '見つけ', '狙', '集め', '手に入れ', '落と', 'ドロップ'],
  wear: ['着', '装備し', '身に', '使', '付け', 'つけ', '替え', '換え', 'かぶ', '被', '履', '残', '持っていけ'],
  off: ['外', '脱', '売'],
  own: ['倉庫', 'バッグ', '鞄', '所持', '手持ち', '持っている', 'あなたの'],
};
const KOREAN_WORDS: Words = {
  hunt: ['사냥', '찾', '파밍', '구하', '구해', '노리', '노려', '떨어'],
  wear: ['입', '착용', '장착', '쓰', '써', '사용', '끼', '껴', '신으', '신어', '바꾸', '바꿔', '교체', '보관'],
  off: ['벗', '팔아', '팔고', '해제'],
  own: ['창고', '가방', '가진', '네 ', '당신의'],
};
const CHINESE_WORDS: Words = {
  hunt: ['猎', '寻', '找', '刷', '搜', '掉落'],
  wear: ['穿', '戴', '装备上', '换上', '用', '保留', '留着'],
  off: ['卸', '脱', '卖', '换下', '换掉'],
  own: ['储物箱', '背包', '挎包', '你的', '您的'],
};
const SPELLED_BEFORE: Words = {
  hunt: [
    'hunt(?:ing)?', 'look(?:ing)? (?:out )?for', 'search(?:ing)? for', 'seek(?:ing)?', 'farm(?:ing)?', 'find(?:ing)?', 'chas(?:e|ing)', 'track(?:ing)? down', 'aim(?:ing)? for', 'go(?:ing)? after', 'get (?:an?|another)', 'eye out for', 'watch for',
    'jag(?:e|t|en)', 'such(?:e|t|en)?', 'farme', 'finde', 'ausschau nach', 'besorg(?:e|t)?',
    'caza(?:d|r)?', 'busca(?:d|r)?', 'farmea(?:r)?', 'encuentra', 'encontrar', 'consigue', 'conseguir',
    'chasse[rz]?', 'traque[rz]?', 'cherche[rz]?', 'recherche[rz]?', 'trouve[rz]?', 'd\u00e9niche[rz]?',
    'ca\u00e7(?:a|ar)', 'cace', 'procur(?:a|e|ar)', 'busque', 'encontre', 'consiga',
    'охоть\\p{L}+(?: за| на)?', 'охотиться(?: за| на)?', 'поохоть\\p{L}+(?: за| на)?', 'ищи(?:те)?', 'искать', 'поищи(?:те)?', 'найди(?:те)?', 'найти', 'фарми\\p{L}*', 'выследи(?:те)?', 'добудь(?:те)?', 'добыть',
  ],
  wear: [
    'wear(?:ing)?', 'put(?:ting)? on', 'equip(?:ping)?', 'swap(?:ping)? (?:in|to)', 'switch(?:ing)? to', 'us(?:e|ing)', 'keep(?:ing)?',
    'trag(?:e|t|en)?', 'zieh(?:e|t|en)?', 'leg(?:e|t|en)', 'r\u00fcste', 'benutze', 'nimm', 'behalte', 'wechs(?:le|elt|eln)',
    'ponte', 'ponerte', 'equipa(?:r|te)?', 'usa(?:r)?', 'lleva(?:r)?', 'conserva(?:r)?',
    'porte[rz]?', 'mets', 'mettez', 'mettre', '\u00e9quipe[rz]?', 'utilise[rz]?', 'enfile[rz]?', 'garde[rz]?',
    'vista', 'veste', 'vestir', 'equip(?:e|ar)', 'coloque', 'coloca', 'ponha', 'mantenha',
    'надень(?:те)?', 'надеть', 'носи(?:те)?', 'экипируй(?:те)?', 'используй(?:те)?', 'возьми(?:те)?', 'оставь(?:те)?',
  ],
  off: [
    'tak(?:e|ing) off', 'replac(?:e|es|ing)', 'swap(?:ping)?(?: out)?', 'sell(?:ing)?', 'salvag(?:e|ing)', 'unequip',
    'ersetz(?:e|t|en)?', 'tausch(?:e|t|en)?', 'verkauf(?:e|t|en)?',
    'qu\u00edtate', 'cambia(?:r)?', 'reemplaza(?:r)?', 'vende(?:r)?',
    'enl\u00e8ve', 'retire', 'remplace[rz]?', 'vends', 'vendez',
    'tire', 'troque', 'troca', 'substitua', 'venda',
    'сними(?:те)?', 'смени(?:те)?', 'замени(?:те)?', 'продай(?:те)?',
  ],
  own: ['your', 'you own', 'you have', 'dein(?:e|en|em|er|es)?', 'tus?', 'ton', 'ta', 'tes', 'votre', 'vos', 'seus?', 'suas?', 'teus?', 'tuas?', 'тво\\p{L}+', 'ваш\\p{L}*'],
};
const SPELLED_AFTER: Words = {
  hunt: [
    '(?:worth|keep) (?:hunting|farming|finding|chasing|looking for)', '(?:one|thing|piece|item|next) to (?:hunt|farm|find|chase|look for)', 'drops? (?:in|at|from|on|deeper|near)',
    'jagen', 'suchen', 'farmen', 'finden',
    'ara(?:y\u0131n|mak)?', 'avla(?:n|y\u0131n|mak)?', 'bul(?:un|mak)?',
  ],
  wear: ['anlegen', 'tragen', 'anziehen', 'ausr\u00fcsten', 'benutzen', 'behalten', 'tak(?:\u0131n|mak)?', 'giy(?:in|mek)?', 'ku\u015fan(?:\u0131n|mak)?', 'kullan(?:\u0131n|mak)?'],
  off: ['ablegen', 'ausziehen', 'ersetzen', 'verkaufen', '\u00e7\u0131kar(?:\u0131n|mak)?', 'de\u011fi\u015ftir(?:in|mek)?', 'sat(?:\u0131n|mak)'],
  own: [
    'in (?:your |the )?(?:stash|bag|satchel|inventory)', 'you (?:own|have|wear|already)',
    'in (?:deiner |der )?(?:truhe|tasche)',
    'en (?:tu |el |la )?(?:alijo|bolsa|zurr\u00f3n|inventario)',
    'dans (?:ton |ta |le |la )?(?:coffre|sac|besace)',
    '(?:no|na) (?:seu |sua |teu |tua )?(?:ba\u00fa|mochila|bolsa)',
    'в (?:тво\\p{L}+ )?(?:тайник\\p{L}*|сумк\\p{L}*)',
    'ambar\\p{L}*', '\u00e7anta\\p{L}*', 'heybe\\p{L}*',
  ],
};

const JAPANESE: Grammar = { before: JAPANESE_WORDS, after: JAPANESE_WORDS, spaced: false, leads: 'after' };
const KOREAN: Grammar = { before: KOREAN_WORDS, after: KOREAN_WORDS, spaced: false, leads: 'after' };
const CHINESE: Grammar = { before: CHINESE_WORDS, after: CHINESE_WORDS, spaced: false, leads: 'before' };
const SPELLED: Grammar = { before: SPELLED_BEFORE, after: SPELLED_AFTER, spaced: true, leads: 'nearest' };

const LEVEL: string = '(?:(?:item|gegenstands|アイテム|아이템)?[\\s-]*level|lvl?\\.?|(?:gegenstands)?stufe|st\\.|n[ií]vel|niveau|ni?v\\.|sv\\.|уров(?:ень|ня|не|нем)|ур\\.?|seviye\\p{L}*|レベル|레벨|等级|级)';
const ORDINAL: string = '(?:\\.|-?(?:го|й|м|er))?';
const JOINER: string = '(?:の|的|de|der|des|du)?';
const LEVEL_BEFORE: readonly RegExp[] = [
  new RegExp(`(?<![\\d.,+/]|\\s-)(\\d{1,3})(?:-|er\\s+|\\s+|${ORDINAL}\\s*${LEVEL}\\s*${JOINER}\\s*)$`, 'iu'),
  new RegExp(`${LEVEL}[\\s-]*(\\d{1,3})\\s*${JOINER}\\s*$`, 'iu'),
];
const LEVEL_AFTER: readonly RegExp[] = [
  new RegExp(`^[\\s,(\uff08]*(?:(?:de|du|von|der|auf|at)\\s+)?${LEVEL}\\s*(\\d{1,3})(?!\\d)`, 'iu'),
  new RegExp(`^[\\s,(\uff08]*(\\d{1,3})${ORDINAL}\\s*${LEVEL}`, 'iu'),
  /^\s*[(\uff08]\s*(\d{1,3})\s*[)\uff09]/u,
];

function grammarOf(text: string): Grammar {
  if (KANA.test(text)) return JAPANESE;
  if (HANGUL.test(text)) return KOREAN;
  return HAN.test(text) ? CHINESE : SPELLED;
}

function heardIn(text: string, words: Words, spaced: boolean, side: 'before' | 'after'): readonly Heard[] {
  return SENSES.flatMap((sense: Sense): Heard[] => {
    const known: string = words[sense].join('|');
    const pattern: RegExp = new RegExp(spaced ? `(?<!\\p{L})(?:${known})(?!\\p{L})` : `(?:${known})`, 'giu');
    return [...text.matchAll(pattern)].map((match: RegExpExecArray): Heard => ({ sense, gap: side === 'after' ? match.index : text.length - match.index - match[0].length }));
  });
}

function nearest(heard: readonly Heard[]): Heard | null {
  return heard.reduce<Heard | null>((best: Heard | null, next: Heard): Heard => (best === null || next.gap < best.gap ? next : best), null);
}

function senseOf(heard: readonly Heard[], reach: number): Said {
  const first: Heard | null = nearest(heard);
  if (first === null) return null;
  if (first.sense !== 'own') return first.sense;
  const atName: boolean = first.gap <= reach;
  const verb: Heard | null = nearest(heard.filter((entry: Heard): boolean => entry.sense !== 'own' && !(atName && entry.sense === 'hunt')));
  return verb === null || verb.sense === 'own' ? 'wear' : verb.sense;
}

function firstOf(patterns: readonly RegExp[], text: string): number | null {
  for (const pattern of patterns) {
    const digits: string | undefined = pattern.exec(text)?.[1];
    if (digits !== undefined) return Number(digits);
  }
  return null;
}

export function sentenceBefore(text: string): string {
  const end: RegExpExecArray | undefined = [...text.matchAll(SENTENCE_END)].at(-1);
  return end === undefined ? text : text.slice(end.index + end[0].length);
}

export function sentenceAfter(text: string): string {
  const [end]: readonly RegExpExecArray[] = [...text.matchAll(SENTENCE_END)];
  return end === undefined ? text : text.slice(0, end.index);
}

export function statedLevel(before: string, after: string): number | null {
  return firstOf(LEVEL_AFTER, after) ?? firstOf(LEVEL_BEFORE, before);
}

export function saidOf(before: string, after: string): Said {
  const grammar: Grammar = grammarOf(`${before}${after}`);
  const reach: number = grammar.spaced ? OWN_REACH.spelled : OWN_REACH.unspaced;
  const told: readonly Heard[] = heardIn(before, grammar.before, grammar.spaced, 'before');
  const then: readonly Heard[] = heardIn(after, grammar.after, grammar.spaced, 'after');
  if (grammar.leads === 'nearest') return senseOf([...told, ...then], reach);
  const [first, second]: readonly (readonly Heard[])[] = grammar.leads === 'before' ? [told, then] : [then, told];
  return senseOf(first === undefined || first.length === 0 ? (second ?? []) : first, reach);
}
