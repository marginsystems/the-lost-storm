import type { Dropdown } from '../hud/dropdown.ts';
import { t } from '../../sim/text/translate.ts';
import { languagePicker } from '../locale/language-picker.ts';
import { createBrowserStore } from '../storage.ts';

const DRAFT = { delayMs: 650 } as const;

interface Detector {
  detect(text: string): Promise<readonly { readonly detectedLanguage: string }[]>;
}

interface TranslatorInstance {
  translate(text: string): Promise<string>;
  destroy(): void;
}

declare global {
  interface Window {
    readonly LanguageDetector?: { create(): Promise<Detector> };
    readonly Translator?: { create(options: { sourceLanguage: string; targetLanguage: string }): Promise<TranslatorInstance> };
  }
}

export interface ChatLanguage {
  readonly layer: HTMLElement;
  readonly bar: HTMLElement;
  readonly menu: HTMLElement;
  readonly spoken: Dropdown;
  readonly feedback: HTMLElement;
  line(parent: HTMLElement, text: string): void;
}

export function chatLanguage(panel: HTMLElement, field: HTMLInputElement): ChatLanguage {
  const store = createBrowserStore();
  const key = 'the-lost-storm.chat-language.v1';
  const layer = document.createElement('div');
  layer.className = 'chat-choice-layer';
  panel.parentElement?.append(layer);
  const bar = document.createElement('div');
  bar.className = 'chat-language';
  const open = document.createElement('button');
  open.type = 'button';
  const menu = document.createElement('div');
  menu.className = 'chat-language-menu';
  menu.hidden = true;
  const target = languagePicker(menu, layer, store.read(key) ?? document.documentElement.lang, true, (): void => refresh());
  const auto = document.createElement('input');
  auto.type = 'checkbox';
  auto.checked = store.read(key + '.auto') === '1';
  const label = document.createElement('label');
  label.append(auto, t('Auto-translate'));
  const outgoing = languagePicker(menu, layer, store.read(key + '.out') ?? target.value(), true, (): void => {
    store.write(key + '.out', outgoing.value());
    preview.textContent = '';
  });
  outgoing.button.setAttribute('aria-label', t('Write in'));
  const spoken = languagePicker(menu, layer, store.read(key + '.spoken') ?? document.documentElement.lang, true, (value: string): void => {
    store.write(key + '.spoken', value);
  });
  spoken.button.setAttribute('aria-label', t('Speak in'));
  spoken.button.before(t('Speak in'));
  const draft = document.createElement('button');
  draft.type = 'button';
  draft.textContent = t('Translate draft');
  const feedback = document.createElement('span');
  feedback.setAttribute('role', 'status');
  const note = document.createElement('small');
  note.textContent = t('Machine translation may be inaccurate. Your browser may download language packs.');
  menu.prepend(t('Read in'));
  outgoing.button.before(label, document.createElement('br'), t('Write in'));
  outgoing.button.after(draft);
  menu.append(note);
  const preview = document.createElement('button');
  preview.type = 'button';
  preview.className = 'chat-preview';

  bar.append(open, feedback, menu);
  field.parentElement?.before(preview, bar);
  let detector: Promise<Detector> | undefined;
  const unavailable = (): void => { feedback.textContent = t('Translation unavailable'); };
  const detect = (): Promise<Detector> => {
    if (!window.LanguageDetector || !window.Translator) throw new Error('unavailable');
    detector ??= window.LanguageDetector.create().catch((error: unknown): never => {
      detector = undefined;
      throw error;
    });
    return detector;
  };
  let queue: Promise<void> = Promise.resolve();
  const translate = async (text: string, language: string): Promise<string> => {
    const model = await detect();
    const source = (await model.detect(text))[0]?.detectedLanguage;
    if (source === undefined || source === 'und' || !window.Translator) throw new Error('unknown language');
    if (source.split('-')[0] === language) return text;
    const provider = window.Translator;
    const job = queue.then(async (): Promise<string> => {
      const engine = await provider.create({ sourceLanguage: source, targetLanguage: language });
      try {
        return await engine.translate(text);
      } finally {
        engine.destroy();
      }
    });
    queue = job.then((): undefined => undefined, (): undefined => undefined);
    return job;
  };
  const paint = (): void => {
    open.textContent = `🌐 ${target.value().toUpperCase()} ${auto.checked ? t('Auto') : t('Translate')}`;
  };
  paint();
  open.addEventListener('click', (): void => {
    menu.hidden = menu.hidden !== true;
    open.setAttribute('aria-expanded', String(!menu.hidden));
  });
  const refresh = (): void => {
    paint();
    preview.textContent = '';
    store.write(key, target.value());
    store.write(key + '.auto', auto.checked ? '1' : '0');
    feedback.textContent = '';
    for (const button of panel.querySelectorAll<HTMLButtonElement>('.chat-translate')) button.dispatchEvent(new Event('refresh'));
  };
  auto.addEventListener('change', refresh);
  let timer = 0;
  field.addEventListener('input', (): void => {
    window.clearTimeout(timer);
    preview.textContent = '';
    const text = field.value;
    const language = outgoing.value();
    if (!auto.checked || text.trim() === '' || text.trimStart().startsWith('/')) return;
    const current = (): boolean => auto.checked && text === field.value && language === outgoing.value();
    timer = window.setTimeout((): void => {
      if (!current()) return;
      void translate(text, language).then((result: string): void => {
        if (current() && result !== text) preview.textContent = t('Use translation · {text}', { text: result });
        return;
      }).catch((): void => { if (current()) unavailable(); });
    }, DRAFT.delayMs);
  });
  preview.addEventListener('click', (): void => draft.click());
  draft.addEventListener('click', (): void => {
    const text = field.value;
    if (text.trim() === '' || text.trimStart().startsWith('/')) {
      feedback.textContent = t('Type a message first');
      return;
    }
    const language = outgoing.value();
    draft.disabled = true;
    void translate(text, language).then((result: string): void => {
      if (text !== field.value || language !== outgoing.value()) return;
      if (result.length > field.maxLength || result.trimStart().startsWith('/')) {
        feedback.textContent = t('Edit the original and retry');
        return;
      }
      field.value = result;
      field.dispatchEvent(new Event('input'));
      menu.hidden = true;
      field.focus();
      feedback.textContent = t('Review before sending');
      return;
    }).catch((): void => { if (text === field.value && language === outgoing.value()) unavailable(); }).finally((): void => { draft.disabled = false; });
  });
  const line = (parent: HTMLElement, text: string): void => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chat-translate';
    button.textContent = '🌐';
    button.setAttribute('aria-label', t('Translate'));
    const translated = document.createElement('span');
    translated.className = 'chat-translated';
    translated.dir = 'auto';
    parent.append(button, translated);
    let revision = 0;
    const run = (): void => {
      const current = ++revision;
      const language = target.value();
      translated.textContent = '…';
      void translate(text, language).then((result: string): void => {
        if (current === revision) translated.textContent = result === text ? '' : t('Auto · {text}', { text: result });
        return;
      }).catch((): void => {
        if (current !== revision) return;
        translated.textContent = '';
        unavailable();
      });
    };
    button.addEventListener('click', run);
    button.addEventListener('refresh', (): void => {
      revision++;
      translated.textContent = '';
      if (auto.checked) run();
    });
    if (auto.checked) run();
  };
  return { layer, bar, menu, spoken, feedback, line };
}
