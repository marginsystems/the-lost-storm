import { applyLinks } from './links.ts';
import type { Links } from './links.ts';

const SERVER_ONLY: RegExp = /<(span|button|p|a)\b([^>]*?)\sdata-server\b([^>]*)>([\s\S]*?)<\/\1>/g;

export function applyServer(html: string, hasServer: boolean): string {
  return html.replace(SERVER_ONLY, (_match: string, tag: string, before: string, after: string, inner: string): string => (hasServer ? `<${tag}${before}${after}>${inner}</${tag}>` : ''));
}

const DESK_KEYS: RegExp = /(<dl\b[^>]*\bclass="[^"]*\btitle-keys-desk\b[^"]*"[^>]*>)[\s\S]*?(<\/dl>)/;

export function applyKeys(html: string, keys: string): string {
  return html.replace(DESK_KEYS, (_match: string, open: string, close: string): string => `${open}${keys}${close}`);
}

function prepareNavigation(html: string): string {
  if (!html.includes('data-site-header') || html.includes('pagereveal')) return html;
  return html.replace('<body>', '<body class="site-interior">').replace('</title>', `</title>
    <style>@view-transition { navigation: auto; }</style>
    <script>
      (function () {
        function handle(event) {
          var transition = event.viewTransition;
          if (!transition) return;
          transition.ready.catch(function () {});
          if (document.hidden) transition.skipTransition();
        }
        window.addEventListener('pageswap', handle);
        window.addEventListener('pagereveal', handle);
      })();
    </script>`);
}

export function buildPage(html: string, links: Links | null, hasServer: boolean, keys: string): string {
  return applyKeys(applyLinks(applyServer(prepareNavigation(html), hasServer), links), keys);
}
