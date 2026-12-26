import type { Content, SkillDef, SkillTreeNodeDef, SkillVariant } from '../../sim/content/types.ts';
import { wornVariants } from '../../sim/powers.ts';
import { t } from '../../sim/text/translate.ts';
import type { PlayerState } from '../../sim/world/types.ts';
import type { HudApi } from './hud-api.ts';
import { el, label, setText } from './dom.ts';

const PREVIEW = {
  switchAfter: 3.6,
  settle: 0.085,
} as const;

export interface SkillPreview {
  draw(dt: number, skill: SkillDef, canvas: HTMLCanvasElement): boolean;
  close(): void;
}

export interface PreviewSlot {
  readonly node: SkillTreeNodeDef;
  readonly element: HTMLElement;
  form: string | null;
}

export interface TreePreview {
  update(dt: number, slot: PreviewSlot | null): void;
  close(): void;
}

export function previewSkills(content: Content, node: SkillTreeNodeDef, worn: readonly SkillVariant[], form: string | null): SkillDef[] {
  const variant: SkillVariant | undefined = node.variants.find((change: SkillVariant): boolean => worn.some((entry: SkillVariant): boolean => entry.becomes === change.skill)) ?? node.variants[0];
  const ids: readonly (string | null | undefined)[] = form === null ? [variant?.becomes, node.unlock] : [form];
  return ids.flatMap((id: string | null | undefined): SkillDef[] => {
    const skill: SkillDef | undefined = id === undefined || id === null ? undefined : content.skills.get(id);
    return skill === undefined ? [] : [skill];
  });
}

export function createTreePreview(api: HudApi): TreePreview {
  const root: HTMLDivElement = el('div', 'tree-preview', null);
  const canvas: HTMLCanvasElement = el('canvas', 'tree-preview-canvas', root);
  const caption: HTMLDivElement = label('tree-preview-caption', '', root);
  const reduced: MediaQueryList = window.matchMedia('(prefers-reduced-motion: reduce)');
  let showing: PreviewSlot | null = null;
  let skills: readonly SkillDef[] = [];
  let index: number = 0;
  let form: string | null = null;
  let time: number = 0;
  let ready: boolean = false;
  const start = (): void => {
    time = 0;
    ready = false;
    root.classList.remove('ready');
  };
  const hide = (): void => {
    showing?.element.classList.remove('featured');
    showing = null;
    root.remove();
  };
  return {
    update(dt: number, slot: PreviewSlot | null): void {
      const preview: SkillPreview | undefined = api.skillPreview;
      if (preview === undefined) return;
      if (slot === null) {
        if (showing !== null) hide();
        return;
      }
      if (slot !== showing || form !== slot.form) {
        hide();
        showing = slot;
        form = slot.form;
        const player: PlayerState = api.world.player;
        skills = previewSkills(api.world.content, slot.node, wornVariants(api.world.content, player.equipped), form);
        index = 0;
        start();
        slot.element.append(root);
      }
      time += dt;
      if (ready && skills.length > 1 && time >= PREVIEW.switchAfter && !reduced.matches) {
        index = (index + 1) % skills.length;
        start();
      }
      const skill: SkillDef | undefined = skills[index];
      if (skill === undefined || time < PREVIEW.settle || (ready && reduced.matches)) return;
      if (!preview.draw(reduced.matches ? 0 : dt, skill, canvas) || ready) return;
      ready = true;
      time = PREVIEW.settle;
      slot.element.classList.add('featured');
      root.classList.add('ready');
      canvas.setAttribute('aria-label', t('{skill} in action', { skill: skill.name }));
      setText(caption, skill.name, true);
      caption.classList.toggle('repeated', skill.id === slot.node.unlock && slot.node.variants.length === 0);
    },
    close(): void {
      hide();
      api.skillPreview?.close();
    },
  };
}
