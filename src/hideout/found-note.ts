import { t } from '../../sim/text/translate.ts';
import type { ItemShown } from '../hud/item-finder.ts';
import type { PointedItems } from '../hud/pointed-items.ts';
import type { SocialToasts, ToastNoteOptions } from './social-toasts.ts';

const FOUND_NOTE = { key: 'found-item', ms: 7000 } as const;

export function foundNote(name: string, shown: ItemShown): ToastNoteOptions | null {
  if (shown === 'in_stash') return { ...FOUND_NOTE, tone: 'auction', title: t('{name} is in your stash', { name }), detail: t('Open the stash in the Hideout and it lights up there.') };
  if (shown === 'in_satchel') return { ...FOUND_NOTE, tone: 'auction', title: t('{name} is in your porter’s satchel', { name }), detail: t('Talk to your porter and it lights up there.') };
  return null;
}

export function createFoundNotes(toasts: Pick<SocialToasts, 'note' | 'dismiss'>, pointed: PointedItems): (name: string, shown: ItemShown) => void {
  pointed.watch((): void => {
    if (pointed.reached() || pointed.found() === null) toasts.dismiss(FOUND_NOTE.key);
  });
  return (name: string, shown: ItemShown): void => {
    const note: ToastNoteOptions | null = foundNote(name, shown);
    if (note !== null) toasts.note(note);
  };
}
