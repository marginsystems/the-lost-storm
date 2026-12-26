import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import type { ConfigEnv, Plugin, ResolvedConfig, ServerOptions, UserConfig, ViteDevServer } from 'vite';
import { PORTAL, portalPage, portalTarget, swapModules } from './tools/portal.ts';
import type { PortalTarget } from './tools/portal.ts';
import { assetVersionDefine } from './tools/asset-versions.ts';
import { devJsonImports } from './tools/dev-json-imports.ts';
import links from './data/links.json' with { type: 'json' };
import { readServerUrl } from './src/backend/server-url.ts';
import { readLinks } from './src/launch/links.ts';
import { loadContent } from './sim/content/content.ts';
import { buildPage } from './src/launch/page-html.ts';
import { defaultBar } from './sim/skill-book.ts';
import { defaultKeys, titleKeyRows, titleKeysHtml, titleNames } from './src/title-keys.ts';
import { firstFrame } from './tools/first-frame.ts';
import { fillShell, guideInputs, guideTreeAssets } from './tools/guide/site.ts';
import type { GuideTreeAsset } from './tools/guide/tree-picture.ts';
import { TREE_PICTURE_DIR } from './tools/guide/tree-picture.ts';
import { fillSitePage } from './tools/site/head.ts';
import { indexedPages, robotsTxt, sitemapXml } from './tools/site/crawl.ts';
import { LLMS_PATH, llmsTxt } from './tools/site/llms.ts';
import { loadChangelog } from './tools/changelog/read.ts';
import { fillChangelog } from './tools/changelog/page.ts';
import { fillPlayPage } from './tools/changelog/play.ts';
import type { PlayNotes } from './tools/changelog/play.ts';
import { CHANGELOG, latestEntry } from './src/changelog/entry.ts';
import type { ChangelogEntry } from './src/changelog/entry.ts';

const ROOT: string = import.meta.dirname;
function pageLinks(linksOut: boolean): Plugin {
  let hasServer: boolean = false;
  return {
    name: 'lost-storm-page-links',
    configResolved(config: ResolvedConfig): void {
      const raw: unknown = config.env['VITE_SERVER_URL'];
      hasServer = readServerUrl(typeof raw === 'string' ? raw : undefined).kind === 'ok';
    },
    transformIndexHtml(html: string): string {
      const content = loadContent();
      const keys: string = titleKeysHtml(titleKeyRows(defaultKeys(content, hasServer), titleNames(content, defaultBar(content))));
      return buildPage(html, linksOut ? readLinks(links) : null, hasServer, keys);
    },
  };
}

function guidePages(): Plugin {
  return {
    name: 'lost-storm-guide',
    transformIndexHtml(html: string): string {
      return fillShell(html);
    },
    configureServer(server: ViteDevServer): void {
      const prefix: string = `/${TREE_PICTURE_DIR}/`;
      server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void): void => {
        const pathname: string = (req.url ?? '').split('?')[0] ?? '';
        if ((req.method !== 'GET' && req.method !== 'HEAD') || !pathname.startsWith(prefix) || !pathname.endsWith('.svg')) {
          next();
          return;
        }
        const asset: GuideTreeAsset | undefined = guideTreeAssets().find((entry: GuideTreeAsset): boolean => entry.href === pathname);
        if (asset === undefined) {
          next();
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(req.method === 'HEAD' ? undefined : asset.svg);
      });
    },
    generateBundle(): void {
      for (const asset of guideTreeAssets()) {
        this.emitFile({ type: 'asset', fileName: asset.fileName, source: asset.svg });
      }
    },
  };
}

function changelogPages(notes: PlayNotes): Plugin {
  return {
    name: 'lost-storm-changelog',
    transformIndexHtml(html: string): string {
      const entries: readonly ChangelogEntry[] = loadChangelog(resolve(ROOT, CHANGELOG.dir), resolve(ROOT, 'public'));
      return fillPlayPage(fillChangelog(html, entries), entries, notes);
    },
  };
}

function siteFiles(): Plugin {
  let hasServer: boolean = false;
  return {
    name: 'lost-storm-site-files',
    configResolved(config: ResolvedConfig): void {
      const raw: unknown = config.env['VITE_SERVER_URL'];
      hasServer = readServerUrl(typeof raw === 'string' ? raw : undefined).kind === 'ok';
    },
    transformIndexHtml(html: string): string {
      return fillSitePage(html, hasServer);
    },
    generateBundle(): void {
      const entries: readonly ChangelogEntry[] = loadChangelog(resolve(ROOT, CHANGELOG.dir), resolve(ROOT, 'public'));
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemapXml(indexedPages(), latestEntry(entries).date) });
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robotsTxt() });
      this.emitFile({ type: 'asset', fileName: LLMS_PATH.slice(1), source: llmsTxt(hasServer) });
    },
  };
}

function assetVersions(): Plugin {
  return {
    name: 'lost-storm-asset-versions',
    config(_config: UserConfig, env: ConfigEnv): UserConfig {
      return { define: { ...assetVersionDefine(resolve(ROOT, 'public'), env.command === 'build'), BUNDLED_SHADE_WEIGHTS: JSON.stringify(readFileSync(resolve(ROOT, 'public/models/rl/echo-policy.bin')).toString('base64')) } };
    },
  };
}

const SERVER: ServerOptions = { port: 5193, open: false };
const BUILD_TARGET: string = 'es2022';
const CHUNK_WARNING_KB: number = 1500;
const PORTAL_PAGE: string = PORTAL.page.from;

function siteConfig(): UserConfig {
  return {
    server: SERVER,
    plugins: [guidePages(), changelogPages('with-notes'), siteFiles(), pageLinks(true), assetVersions(), devJsonImports(), firstFrame(ROOT)],
    build: {
      target: BUILD_TARGET,
      chunkSizeWarningLimit: CHUNK_WARNING_KB,
      rollupOptions: {
        input: {
          landing: resolve(ROOT, 'index.html'),
          play: resolve(ROOT, 'play/index.html'),
          changelog: resolve(ROOT, 'changelog/index.html'),
          story: resolve(ROOT, 'story/index.html'),
          armory: resolve(ROOT, 'armory/index.html'),
          auction: resolve(ROOT, 'auction/index.html'),
          heroes: resolve(ROOT, 'heroes/index.html'),
          forums: resolve(ROOT, 'forums/index.html'),
          support: resolve(ROOT, 'support/index.html'),
          link: resolve(ROOT, 'link/index.html'),
          ...guideInputs(ROOT),
        },
      },
    },
  };
}

function portalConfig(target: PortalTarget): UserConfig {
  return {
    base: './',
    envDir: false,
    publicDir: false,
    plugins: [pageLinks(!target.sealed), changelogPages('tag-only'), assetVersions(), firstFrame(ROOT), swapModules(ROOT, target.swaps), portalPage(resolve(ROOT, 'public'), readLinks(links).site, target)],
    build: {
      target: BUILD_TARGET,
      chunkSizeWarningLimit: CHUNK_WARNING_KB,
      outDir: resolve(ROOT, target.outDir),
      emptyOutDir: true,
      rollupOptions: { input: { play: resolve(ROOT, PORTAL_PAGE) } },
    },
  };
}

export default defineConfig((env: ConfigEnv): UserConfig => {
  const target: PortalTarget | null = portalTarget(env.mode);
  return target === null ? siteConfig() : portalConfig(target);
});
