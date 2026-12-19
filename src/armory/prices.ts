import type { Content } from '../../sim/content/types.ts';
import { exchange } from '../backend/api.ts';
import type { Answer } from '../backend/api.ts';
import { readServerUrl } from '../backend/server-url.ts';
import type { ServerUrl } from '../backend/server-url.ts';
import { unfold } from './motion.ts';
import { readSummary } from './summary.ts';
import type { Summary } from './summary.ts';
import { gold, link, node } from './view.ts';

const POLLING = { timeoutMs: 10000, intervalMs: 30000, freshMs: 25000, debounceMs: 180 } as const;

interface Known {
  readonly summary: Summary;
  readonly at: number;
}

export function shortDate(at: string): HTMLTimeElement {
  const time: HTMLTimeElement = node('time', new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
  time.dateTime = at;
  return time;
}

export function prices(content: Content): (base: string) => HTMLElement {
  const server: ServerUrl = readServerUrl(import.meta.env.VITE_SERVER_URL);
  const known: Map<string, Known> = new Map<string, Known>();
  let section: HTMLElement = node('section', '', 'prices');
  let current: string = '';
  let shown: string = '';
  let request: AbortController | null = null;
  let timer: number = 0;

  function draw(summary: Summary | null): void {
    const heading: HTMLElement = node('div');
    if (summary === null) heading.append(node('h3', 'Sales unavailable'));
    else {
      const count: string = `${summary.listed.toLocaleString('en-US')} listed`;
      const target: string = `/auction/?base=${encodeURIComponent(current)}`;
      heading.append(node('h3', summary.sales.length === 0 ? 'No sales yet' : 'Last sales'));
      heading.append(summary.listed === 0 || location.pathname + location.search === target ? node('small', count) : link(`${count} →`, target));
    }
    section.replaceChildren(heading);
    for (const sale of summary?.sales ?? []) {
      const row: HTMLElement = node('div');
      const rarity: string = content.rarities.find((r): boolean => r.id === sale.rarity)?.name ?? sale.rarity;
      row.append(shortDate(sale.soldAt), node('span', `${rarity} · Lv ${sale.level}`), gold(sale.price));
      section.append(row);
    }
  }

  async function refresh(): Promise<void> {
    if (request !== null || !section.isConnected || section.getClientRects().length === 0 || document.hidden) return;
    if (Date.now() - (known.get(current)?.at ?? -Infinity) < POLLING.freshMs) return;
    const controller: AbortController = new AbortController();
    request = controller;
    const timeout: number = window.setTimeout((): void => controller.abort(), POLLING.timeoutMs);
    const response: Answer | null = server.kind === 'ok'
      ? await exchange(fetch, `${server.url}/v1/auction/summary?base=${encodeURIComponent(current)}`, { method: 'GET', credentials: 'omit', cache: 'no-store', signal: controller.signal })
      : null;
    window.clearTimeout(timeout);
    if (request !== controller) return;
    request = null;
    const answer: Summary | null = response?.status === 200 ? readSummary(response.body) : null;
    if (answer !== null) known.set(current, { summary: answer, at: Date.now() });
    const summary: Summary | null = answer ?? known.get(current)?.summary ?? null;
    const next: string = JSON.stringify(summary);
    if (next === shown) return;
    shown = next;
    unfold(section, (): void => draw(summary));
  }

  window.setInterval((): void => { void refresh(); }, POLLING.intervalMs);
  document.addEventListener('visibilitychange', (): void => { void refresh(); });
  window.addEventListener('resize', (): void => { if (shown === '') void refresh(); });
  return (base: string): HTMLElement => {
    request?.abort();
    request = null;
    current = base;
    shown = '';
    section = node('section', '', 'prices');
    section.setAttribute('aria-live', 'polite');
    const last: Known | undefined = known.get(base);
    if (last !== undefined) {
      shown = JSON.stringify(last.summary);
      draw(last.summary);
    }
    window.clearTimeout(timer);
    timer = window.setTimeout((): void => { void refresh(); }, POLLING.debounceMs);
    return section;
  };
}
