import { el } from '../hud/dom.ts';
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
  readonly voiceOptions: HTMLElement;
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
  const row = (parent: HTMLElement, name: string, value: string, change: (id: string) => void): Dropdown => {
    const group = el('div', 'chat-language-row', parent);
    el('span', 'chat-language-name', group).textContent = name;
    const picker = languagePicker(group, layer, value, true, change);
    picker.button.setAttribute('aria-label', name);
    picker.list.setAttribute('aria-label', name);
    return picker;
  };
  const message = el('div', 'chat-language-menu', bar);
  message.hidden = true;
  const dismiss = (parent: HTMLElement, title: string): void => {
    const heading = el('div', 'chat-language-heading', parent);
    heading.textContent = title;
    const close = el('button', 'chat-language-close', heading);
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', t('Close'));
    close.addEventListener('click', hide);
  };
  dismiss(menu, t('Translation settings'));
  const target = row(menu, t('Incoming messages'), store.read(key) ?? document.documentElement.lang, (): void => refresh());
  const toggle = (name: string, enabled: boolean): HTMLInputElement => {
    const label = el('label', 'chat-language-toggle', menu);
    const check = el('input', '', label);
    check.type = 'checkbox';
    check.checked = enabled;
    label.append(name);
    return check;
  };
  const auto = toggle(t('Auto-translate incoming messages'), store.read(key + '.auto') === '1');
  const note = el('small', '', menu);
  note.textContent = t('Machine translation may be inaccurate. Your browser may download language packs.');
  const outgoing = row(menu, t('Translate drafts to'), store.read(key + '.out') ?? target.value(), (): void => {
    store.write(key + '.out', outgoing.value());
    updateDraft();
  });
  const savedPreview = store.read(key + '.preview');
  const suggest = toggle(t('Preview translations as I type'), savedPreview === null ? auto.checked : savedPreview === '1');
  const draft = el('button', 'chat-draft', menu);
  draft.type = 'button';
  draft.textContent = t('Translate draft');
  const voice = el('div', 'chat-voice-options', menu);
  voice.hidden = true;
  const spoken = row(voice, t('Spoken language'), store.read(key + '.spoken') ?? document.documentElement.lang, (value: string): void => {
    store.write(key + '.spoken', value);
  });
  const feedback = document.createElement('span');
  feedback.setAttribute('role', 'status');
  dismiss(message, t('Translate message'));
  let selected: ((language: string) => void) | undefined;
  const once = row(message, t('Translate to'), target.value(), (id: string): void => selected?.(id));
  const original = el('div', 'chat-original', message);
  original.dir = 'auto';
  const resultLine = el('div', 'chat-result', message);
  resultLine.dir = 'auto';
  resultLine.setAttribute('role', 'status');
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
  function hide(): void {
    selected = undefined;
    message.hidden = true;
    menu.hidden = true;
    open.setAttribute('aria-expanded', 'false');
    for (const picker of [target, outgoing, spoken, once]) picker.close();
  }
  const paint = (): void => {
    open.textContent = '🌐 ' + t('Translation');
    open.classList.toggle('auto-enabled', auto.checked);
  };
  paint();
  hide();
  open.addEventListener('click', (): void => {
    const show = menu.hidden === true;
    hide();
    if (!show) return;
    updateDraft();
    menu.hidden = false;
    menu.scrollTop = 0;
    open.setAttribute('aria-expanded', 'true');
  });
  window.addEventListener('pointerdown', (event: PointerEvent): void => {
    if (menu.hidden === true && message.hidden === true) return;
    if (event.target instanceof Node && (bar.contains(event.target) || layer.contains(event.target))) return;
    hide();
  }, true);
  window.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || (menu.hidden === true && message.hidden === true) || layer.querySelector('.open') !== null) return;
    event.preventDefault();
    event.stopPropagation();
    hide();
  }, true);
  const refresh = (): void => {
    paint();
    store.write(key + '.preview', suggest.checked ? '1' : '0');
    store.write(key, target.value());
    store.write(key + '.auto', auto.checked ? '1' : '0');
    feedback.textContent = '';
    for (const button of panel.querySelectorAll<HTMLButtonElement>('.chat-translate')) button.dispatchEvent(new Event('refresh'));
  };
  auto.addEventListener('change', refresh);
  let timer = 0;
  function updateDraft(): void {
    draft.disabled = field.value.trim() === '' || field.value.trimStart().startsWith('/');
    window.clearTimeout(timer);
    preview.textContent = '';
    const text = field.value;
    const language = outgoing.value();
    if (!suggest.checked || text.trim() === '' || text.trimStart().startsWith('/')) return;
    const current = (): boolean => suggest.checked && text === field.value && language === outgoing.value();
    timer = window.setTimeout((): void => {
      if (!current()) return;
      void translate(text, language).then((result: string): void => {
        if (current() && result !== text) preview.textContent = t('Use translation · {text}', { text: result });
        return;
      }).catch((): void => { if (current()) unavailable(); });
    }, DRAFT.delayMs);
  }
  field.addEventListener('input', updateDraft);
  updateDraft();
  suggest.addEventListener('change', (): void => {
    store.write(key + '.preview', suggest.checked ? '1' : '0');
    updateDraft();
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
      hide();
      field.focus();
      feedback.textContent = t('Review before sending');
      return;
    }).catch((): void => { if (text === field.value && language === outgoing.value()) unavailable(); }).finally((): void => { draft.disabled = false; });
  });
  const line = (parent: HTMLElement, text: string): void => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chat-translate';
    button.textContent = t('Translate');
    button.setAttribute('aria-label', t('Translate'));
    const translated = document.createElement('span');
    translated.className = 'chat-translated';
    translated.dir = 'auto';
    parent.append(button, translated);
    let revision = 0;
    const run = (): void => {
      const current = ++revision;
      translated.textContent = '…';
      void translate(text, target.value()).then((result: string): void => {
        if (current === revision) translated.textContent = result === text ? '' : t('Auto · {text}', { text: result });
        return;
      }).catch((): void => {
        if (current !== revision) return;
        translated.textContent = '';
        unavailable();
      });
    };
    button.addEventListener('click', (): void => {
      hide();
      original.textContent = text;
      once.select(target.value());
      message.hidden = false;
      message.scrollTop = 0;
      let request = 0;
      const show = (language: string): void => {
        const current = ++request;
        resultLine.textContent = '…';
        void translate(text, language).then((result: string): void => {
          if (selected === show && current === request) resultLine.textContent = result === text ? t('Already in this language') : result;
          return;
        }).catch((): void => {
          if (selected === show && current === request) resultLine.textContent = t('Translation unavailable');
        });
      };
      selected = show;
      show(once.value());
    });
    button.addEventListener('refresh', (): void => {
      revision++;
      translated.textContent = '';
      if (auto.checked) run();
    });
    if (auto.checked) run();
  };
  return { layer, bar, voiceOptions: voice, spoken, feedback, line };
}
