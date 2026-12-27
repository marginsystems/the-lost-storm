import type { Content, SkillDef, SkillTreeNodeDef, SkillVariant, StatBlock } from '../../sim/content/types.ts';
import { wornVariants } from '../../sim/powers.ts';
import { t } from '../../sim/text/translate.ts';
import type { PlayerState } from '../../sim/world/types.ts';
import type { HudApi } from './hud-api.ts';
import { studyPoint, type SkillStudy, type StudyTake } from './skill-study.ts';
import { createSkillTheatre, type SkillTheatre } from './skill-theatre.ts';
import { actionButton } from './preview-controls.ts';
import { isStartingPlace } from '../../sim/progression.ts';
import { el, label, setText } from './dom.ts';

const PREVIEW = {
  switchAfter: 3.6,
  settle: 0.085,
} as const;

export interface PreviewOptions {
  readonly targets: 'single' | 'group';
  readonly speed: 'normal' | 'slow';
  readonly replay?: number;
  readonly cycle?: number;
  readonly allocated?: readonly string[];
  readonly stats?: StatBlock;
}

export interface SkillPreview {
  draw(dt: number, skill: SkillDef, canvas: HTMLCanvasElement, options?: PreviewOptions): boolean;
  close(): void;
}

export interface PreviewSlot {
  readonly node: SkillTreeNodeDef;
  readonly element: HTMLElement;
  readonly study?: SkillStudy;
  form: string | null;
}

export interface TreePreview {
  update(dt: number, slot: PreviewSlot | null): void;
  readonly expand: () => void;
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

export function createTreePreview(api: HudApi, panel: HTMLElement, head: HTMLElement): TreePreview {
  const theatre: SkillTheatre = createSkillTheatre(api, panel, head);
  const starts: readonly SkillTreeNodeDef[] = api.world.content.skillTree.filter(isStartingPlace);
  const root: HTMLDivElement = el('div', 'tree-preview', null);
  const canvas: HTMLCanvasElement = el('canvas', 'tree-preview-canvas', root);
  const caption: HTMLDivElement = label('tree-preview-caption', '', root);
  const expand = (): void => {
    if (showing === null || theatre.playing()) return;
    const beginning: boolean = showing.element.closest('.tree-beginning') !== null;
    theatre.open({ ...showing, form: showing.form ?? forms[index] ?? null }, beginning ? starts : []);
    ready = false;
    root.classList.remove('ready');
  };
  const enlarge: HTMLButtonElement = actionButton(root, 'study-launch', t('Preview'), expand);
  panel.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.code !== 'KeyV' || event.target instanceof HTMLInputElement || event.repeat || theatre.playing() || showing === null || event.metaKey || event.ctrlKey || event.altKey) return;
    event.stopPropagation();
    event.preventDefault();
    expand();
  });
  const reduced: MediaQueryList = window.matchMedia('(prefers-reduced-motion: reduce)');
  let showing: PreviewSlot | null = null;
  let skills: readonly SkillDef[] = [];
  let builds: readonly StudyTake[] = [];
  let forms: readonly (string | null)[] = [];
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
    expand,
    update(dt: number, slot: PreviewSlot | null): void {
      const preview: SkillPreview | undefined = api.skillPreview;
      if (preview === undefined) return;
      if (theatre.playing()) {
        theatre.update(dt);
        return;
      }
      if (slot === null) {
        if (showing !== null) hide();
        return;
      }
      if (slot !== showing || form !== slot.form) {
        hide();
        showing = slot;
        form = slot.form;
        const player: PlayerState = api.world.player;
        const examples: readonly SkillDef[] = previewSkills(api.world.content, slot.node, wornVariants(api.world.content, player.equipped), form);
        const choices: readonly (string | null)[] = examples.length > 0 ? examples.map((skill: SkillDef): string => skill.id) : [null];
        forms = choices;
        builds = choices.flatMap((choice: string | null): StudyTake[] => {
          const study: SkillStudy = choice === null && slot.study !== undefined ? slot.study : studyPoint(api.world, slot.node, choice);
          return study.after === null ? [] : [study.after];
        });
        skills = builds.map((build: StudyTake): SkillDef => build.skill);
        const inline: boolean = slot.element.classList.contains('chart-preview');
        if (inline) root.append(enlarge);
        else enlarge.remove();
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
      const build: StudyTake | undefined = builds[index];
      if (build === undefined || !preview.draw(reduced.matches ? 0 : dt, skill, canvas, { targets: 'single', speed: 'slow', allocated: build.allocated, stats: build.stats }) || ready) return;
      ready = true;
      time = PREVIEW.settle;
      slot.element.classList.add('featured');
      root.classList.add('ready');
      canvas.setAttribute('aria-label', t('{skill} in action', { skill: skill.name }));
      setText(caption, skill.name, true);
      caption.classList.toggle('repeated', skill.id === slot.node.unlock && slot.node.variants.length === 0);
    },
    close(): void {
      theatre.close();
      hide();
      api.skillPreview?.close();
    },
  };
}
