import { key, t } from '../sim/text/translate.ts';

export interface StaticText {
  readonly selector: string;
  readonly attribute: 'text' | 'aria-label';
  readonly texts: readonly string[];
}

export const TITLE_STATIC: readonly StaticText[] = [
  { selector: '#title-reset', attribute: 'text', texts: [key('Start over')] },
  { selector: '#title-controls-open', attribute: 'text', texts: [key('Controls')] },
  { selector: '#title-credits-open', attribute: 'text', texts: [key('Credits')] },
  { selector: '#title .title-foot-legal a', attribute: 'text', texts: [key('Guide'), key('Privacy'), key('Terms')] },
  { selector: '#title-maker', attribute: 'text', texts: [key('Built by Mergestorm')] },
  { selector: '#title .title-keys-touch dt', attribute: 'text', texts: [key('Left thumb'), key('Tap'), key('Right buttons'), key('Top buttons'), key('Pinch')] },
  {
    selector: '#title .title-keys-touch dd',
    attribute: 'text',
    texts: [key('Move'), key('Attack, talk, pick up, travel'), key('Attack, skills, dodge, flasks'), key('Inventory · Character · Skills · Map · Menu'), key('Zoom')],
  },
  { selector: '#title .title-support span', attribute: 'text', texts: [key('Supporter Packs')] },
  { selector: '#title-feedback', attribute: 'aria-label', texts: [key('Feedback')] },
];

export function staticSource(entry: StaticText, shown: string): string | null {
  const source: string = shown.trim();
  return entry.texts.includes(source) ? source : null;
}

export function translateStatic(root: ParentNode, entries: readonly StaticText[] = TITLE_STATIC): void {
  for (const entry of entries) {
    for (const element of root.querySelectorAll<HTMLElement>(entry.selector)) {
      const shown: string = entry.attribute === 'text' ? element.textContent : (element.getAttribute(entry.attribute) ?? '');
      const source: string | null = staticSource(entry, shown);
      if (source === null) continue;
      if (entry.attribute === 'text') element.textContent = t(source);
      else element.setAttribute(entry.attribute, t(source));
    }
  }
}
