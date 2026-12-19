import type { Person, ZoneNames } from './social-model.ts';
import type { RowActions, SocialRow } from './social-row.ts';
import { createSocialRow, SOCIAL_ROW } from './social-row.ts';

export interface SocialList {
  show(people: readonly Person[]): void;
}

export function createSocialList(list: HTMLUListElement, withActions: boolean, zoneName: ZoneNames, actions: RowActions): SocialList {
  const rows: Map<string, SocialRow> = new Map<string, SocialRow>();
  return {
    show(people: readonly Person[]): void {
      const keys: ReadonlySet<string> = new Set<string>(people.map((person: Person): string => person.key));
      for (const [rowKey, row] of rows) {
        if (keys.has(rowKey)) continue;
        rows.delete(rowKey);
        row.element.inert = true;
        row.element.classList.add('leaving');
        window.setTimeout((): void => row.element.remove(), SOCIAL_ROW.leaveMs);
      }
      let before: HTMLLIElement | null = null;
      for (const person of people.toReversed()) {
        const known: SocialRow | undefined = rows.get(person.key);
        const row: SocialRow = known ?? createSocialRow(person, withActions, zoneName, actions);
        if (known === undefined) rows.set(person.key, row);
        else known.update(person);
        if (known === undefined || row.element.nextElementSibling !== before) list.insertBefore(row.element, before);
        before = row.element;
      }
    },
  };
}
