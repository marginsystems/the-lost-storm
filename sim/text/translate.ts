export type TextParams = Readonly<Record<string, string | number>>;

export const PLURAL_FORMS = ['zero', 'one', 'two', 'few', 'many', 'other'] as const;
export type PluralForm = (typeof PLURAL_FORMS)[number];

export type PluralText = Readonly<Partial<Record<PluralForm, string>>> & { readonly other: string };

export type UiEntry = string | PluralText;

export type UiText = ReadonlyMap<string, UiEntry>;

const PARAM: RegExp = /\{([A-Za-z][A-Za-z0-9]*)\}/g;

export type ListKind = 'and' | 'or';

interface Catalog {
  readonly text: UiText;
  readonly plurals: Intl.PluralRules;
  readonly lists: Readonly<Record<ListKind, Intl.ListFormat>> | null;
}

const ENGLISH_LIST_JOIN: Readonly<Record<ListKind, string>> = { and: ', ', or: ' or ' };

let catalog: Catalog = { text: new Map<string, UiEntry>(), plurals: new Intl.PluralRules('en'), lists: null };

export function setUiText(next: UiText, locale: string = 'en'): void {
  const lists: Catalog['lists'] =
    locale === 'en' ? null : { and: new Intl.ListFormat(locale, { type: 'conjunction' }), or: new Intl.ListFormat(locale, { type: 'disjunction' }) };
  catalog = { text: next, plurals: new Intl.PluralRules(locale), lists };
}

export function listText(items: readonly string[], kind: ListKind = 'and'): string {
  if (catalog.lists === null) return items.join(ENGLISH_LIST_JOIN[kind]);
  return catalog.lists[kind].format(items);
}

export function fill(template: string, params: TextParams): string {
  return template.replace(PARAM, (whole: string, name: string): string => {
    const value: string | number | undefined = params[name];
    return value === undefined ? whole : String(value);
  });
}

export function key<T extends string>(source: T): T {
  return source;
}

function pluralOf(entry: PluralText, count: number): string {
  const form: PluralForm = catalog.plurals.select(count);
  return entry[form] ?? entry.other;
}

export function t(source: string, params: TextParams = {}): string {
  const entry: UiEntry | undefined = catalog.text.get(source);
  if (entry === undefined) return fill(source, params);
  return fill(typeof entry === 'string' ? entry : entry.other, params);
}

export function tn(one: string, other: string, count: number, params: TextParams = {}): string {
  const all: TextParams = { count, ...params };
  const entry: UiEntry | undefined = catalog.text.get(other);
  if (entry === undefined) return fill(count === 1 ? one : other, all);
  return fill(typeof entry === 'string' ? entry : pluralOf(entry, count), all);
}
