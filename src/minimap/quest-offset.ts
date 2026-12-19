export const QUEST_OFFSET = {
  reader: '.hud-quests',
  property: '--minimap-shaped-h',
} as const;

export interface OffsetReader {
  readonly style: Pick<CSSStyleDeclaration, 'setProperty'>;
}

export function offsetQuests(quests: OffsetReader | null, height: number): boolean {
  if (quests === null) return false;
  quests.style.setProperty(QUEST_OFFSET.property, `${height}px`);
  return true;
}
