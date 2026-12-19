export type NameRoute = 'own_profile' | 'player_menu';

export interface NamedText {
  readonly before: string;
  readonly name: string;
  readonly after: string;
}

const WORD: RegExp = /[\p{L}\p{N}]/u;

function standsAlone(text: string, at: number, length: number): boolean {
  return !WORD.test(text.slice(0, at).slice(-1)) && !WORD.test(text.slice(at + length, at + length + 1));
}

export function nameRoute(name: string, own: boolean, selfName: string | null): NameRoute {
  if (own) return 'own_profile';
  return selfName !== null && selfName.toLowerCase() === name.toLowerCase() ? 'own_profile' : 'player_menu';
}

export function splitAtName(text: string, name: string | undefined): NamedText | null {
  if (name === undefined || name === '') return null;
  for (let at: number = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
    if (standsAlone(text, at, name.length)) return { before: text.slice(0, at), name, after: text.slice(at + name.length) };
  }
  return null;
}
