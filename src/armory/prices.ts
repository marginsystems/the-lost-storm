import type { Content } from '../../sim/content/types.ts';
import { exchange } from '../backend/api.ts';
import type { Answer } from '../backend/api.ts';
import { readServerUrl } from '../backend/server-url.ts';
import type { ServerUrl } from '../backend/server-url.ts';
import { readSummary } from './summary.ts';
import type { Summary } from './summary.ts';
import { link, node } from './view.ts';

const POLLING = { timeoutMs: 10000, intervalMs: 30000, debounceMs: 180 } as const;

export function prices(content: Content): (base: string) => HTMLElement {
  const server: ServerUrl = readServerUrl(import.meta.env.VITE_SERVER_URL);
  const section: HTMLElement = node('section', '', 'prices');
  const heading: HTMLElement = node('div');
  const count: HTMLElement = node('strong');
  const history: HTMLElement = node('div');
  const market: HTMLAnchorElement = link('Auction House →', '/auction/');
  heading.append(count, market);
  section.setAttribute('aria-live', 'polite');
  section.append(heading, node('small', 'Last sales · All levels and rarities'), history);
  let current: string = '';
  let request: AbortController | null = null;
  let timer: number = 0;

  async function refresh(): Promise<void> {
    if (request !== null || !section.isConnected || section.getClientRects().length === 0 || document.hidden) return;
    const controller: AbortController = new AbortController();
    request = controller;
    const timeout: number = window.setTimeout((): void => controller.abort(), POLLING.timeoutMs);
    const response: Answer | null = server.kind === 'ok'
      ? await exchange(fetch, server.url + '/v1/auction/summary?base=' + encodeURIComponent(current), { method: 'GET', credentials: 'omit', cache: 'no-store', signal: controller.signal })
      : null;
    window.clearTimeout(timeout);
    if (request !== controller) return;
    request = null;
    const summary: Summary | null = response?.status === 200 ? readSummary(response.body) : null;
    history.replaceChildren();
    count.textContent = summary === null ? 'Unavailable' : `${summary.listed.toLocaleString()} listed`;
    if (summary === null) history.append(node('small', 'Could not load auction data.'));
    else if (summary.sales.length === 0) history.append(node('small', 'No sales yet.'));
    else for (const sale of summary.sales) {
      const row: HTMLElement = node('div');
      const rarity: string = content.rarities.find((r): boolean => r.id === sale.rarity)?.name ?? sale.rarity;
      const time: HTMLTimeElement = node('time', new Date(sale.soldAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
      time.dateTime = sale.soldAt;
      time.setAttribute('aria-label', new Date(sale.soldAt).toLocaleString());
      row.append(time, node('span', `${rarity} · Lv ${sale.level}`), node('b', `${sale.price.toLocaleString()} gold`));
      history.append(row);
    }
  }

  window.setInterval((): void => { void refresh(); }, POLLING.intervalMs);
  document.addEventListener('visibilitychange', (): void => { void refresh(); });
  window.addEventListener('resize', (): void => {
    if (count.textContent === 'Loading…') void refresh();
  });
  return (base: string): HTMLElement => {
    if (base !== current) {
      current = base;
      request?.abort();
      request = null;
      count.textContent = 'Loading…';
      history.replaceChildren();
      market.href = '/auction/?base=' + encodeURIComponent(base);
    }
    window.clearTimeout(timer);
    timer = window.setTimeout((): void => { void refresh(); }, POLLING.debounceMs);
    return section;
  };
}
