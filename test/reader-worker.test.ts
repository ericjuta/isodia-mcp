import { expect, mock, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const storyText = readFileSync(
  new URL('../deploy/askgina-os-walkthrough/publications/askgina-os-v1.json', import.meta.url),
  'utf8',
);

mock.module('virtual:isodia/walkthroughs', () => ({ default: { 'askgina-os-v1': storyText } }));

const shell = '<!doctype html><html><head><title>Isodia</title></head><body><div id="root"></div>shell</body></html>';

const ASSETS = {
  async fetch(input: Request | URL | string): Promise<Response> {
    const url = input instanceof URL ? input : new URL(typeof input === 'string' ? input : input.url);
    const { pathname } = url;
    if (pathname === '/') {
      return new Response(shell, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    if (pathname.startsWith('/assets/') || pathname === '/og-askgina-os-v1.png' || pathname.startsWith('/og/askgina-os-v1/')) {
      return new Response(`asset:${pathname}`, { status: 200 });
    }
    return new Response('not found', { status: 404 });
  },
};

// The Worker is excluded from the root tsconfig, so load it dynamically by a runtime specifier.
const readerPath = '../src/worker/reader';

interface ReaderWorker {
  default: {
    fetch(request: Request, env: { ASSETS: typeof ASSETS }): Promise<Response>;
  };
}

let readerPromise: Promise<ReaderWorker> | undefined;

function loadReader(): Promise<ReaderWorker> {
  return (readerPromise ??= import(readerPath));
}

async function fetchWorker(path: string, init?: RequestInit): Promise<Response> {
  const worker = await loadReader();
  return worker.default.fetch(new Request(`https://reader.test${path}`, init), { ASSETS });
}

test('serves robots.txt with a sitemap', async () => {
  const res = await fetchWorker('/robots.txt');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('text/plain');
  expect(await res.text()).toContain('Sitemap: https://reader.test/sitemap.xml');
});

test('serves sitemap.xml with walkthrough and markdown URLs', async () => {
  const res = await fetchWorker('/sitemap.xml');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('application/xml');
  const body = await res.text();
  expect(body).toContain('/w/askgina-os-v1');
  expect(body).toContain('/w/askgina-os-v1.md');
});

test('serves agent indexes for llms.txt, docs, api and llms-full.txt', async () => {
  for (const path of ['/llms.txt', '/docs/llms.txt']) {
    const res = await fetchWorker(path);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/markdown');
    const body = await res.text();
    expect(body).toContain('# Isodia Architecture Walkthroughs');
    expect(body).toContain('https://reader.test/w/askgina-os-v1');
    expect(body).toContain('/.well-known/api-catalog');
  }

  const api = await fetchWorker('/api/llms.txt');
  expect(api.status).toBe(200);
  expect(api.headers.get('content-type')).toContain('text/markdown');
  const apiBody = await api.text();
  expect(apiBody).toContain('GET /api/walkthroughs/askgina-os-v1');
  expect(apiBody).toContain('/openapi.json');

  const full = await fetchWorker('/llms-full.txt');
  expect(full.status).toBe(200);
  expect(full.headers.get('content-type')).toContain('text/markdown');
  expect(await full.text()).toContain('How Ask Gina OS works');
});

test('serves the OpenAPI 3.1 specification', async () => {
  const res = await fetchWorker('/openapi.json');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('application/openapi+json');
  const spec = await res.json();
  expect(spec.openapi).toBe('3.1.0');
  expect(spec.paths['/api/walkthroughs/{id}'].get).toBeDefined();
});

test('serves docs, about and privacy as HTML and Markdown', async () => {
  const pages = [
    { path: '/docs', title: 'API & Walkthrough Documentation' },
    { path: '/about', title: 'About Isodia Walkthroughs' },
    { path: '/privacy', title: 'Privacy' },
  ];

  for (const { path, title } of pages) {
    const html = await fetchWorker(path, { headers: { accept: 'text/html' } });
    expect(html.status).toBe(200);
    expect(html.headers.get('content-type')).toContain('text/html');
    expect(await html.text()).toContain(title);

    const md = await fetchWorker(path, { headers: { accept: 'text/markdown' } });
    expect(md.status).toBe(200);
    expect(md.headers.get('content-type')).toContain('text/markdown');
    expect(await md.text()).toContain(`# ${title}`);
  }
});

test('serves well-known API catalog and ARD discovery documents', async () => {
  const catalog = await fetchWorker('/.well-known/api-catalog');
  expect(catalog.status).toBe(200);
  expect(catalog.headers.get('content-type')).toContain('application/linkset+json');
  const linkset = await catalog.json();
  expect(linkset.linkset[0].anchor).toBe('https://reader.test/api/walkthroughs/askgina-os-v1');

  const ard = await fetchWorker('/.well-known/ard.json');
  expect(ard.status).toBe(200);
  expect(ard.headers.get('content-type')).toContain('application/json');
  const document = await ard.json();
  expect(document.entries[0].id).toBe('askgina-os-v1');
  expect(document.entries[0].url).toBe('https://reader.test/w/askgina-os-v1');
});

test('serves the primary walkthrough at root and index.md', async () => {
  const index = await fetchWorker('/index.md');
  expect(index.status).toBe(200);
  expect(index.headers.get('content-type')).toContain('text/markdown');
  expect(await index.text()).toContain('How Ask Gina OS works');

  const markdown = await fetchWorker('/', { headers: { accept: 'text/markdown' } });
  expect(markdown.status).toBe(200);
  expect(markdown.headers.get('content-type')).toContain('text/markdown');
  expect(await markdown.text()).toContain('How Ask Gina OS works');

  const html = await fetchWorker('/', { headers: { accept: 'text/html' } });
  expect(html.status).toBe(302);
  expect(html.headers.get('location')).toBe('https://reader.test/w/askgina-os-v1');
});

test('serves walkthrough JSON and reports missing walkthroughs', async () => {
  const found = await fetchWorker('/api/walkthroughs/askgina-os-v1');
  expect(found.status).toBe(200);
  expect(found.headers.get('content-type')).toContain('application/json');
  const story = await found.json();
  expect(story.schemaVersion).toBe(1);

  const missing = await fetchWorker('/api/walkthroughs/nope');
  expect(missing.status).toBe(404);
  expect(missing.headers.get('content-type')).toContain('application/json');
  const error = await missing.json();
  expect(error.error).toBeString();
});

test('serves an embed with Ask Gina OS frame origins', async () => {
  const res = await fetchWorker('/w/askgina-os-v1/embed?step=start-here');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('text/html');
  expect(res.headers.get('content-security-policy')).toContain(
    'frame-ancestors https://github.com https://app.notion.com https://www.notion.so',
  );
  expect(await res.text()).toContain('shell');
});

test('serves walkthrough HTML with overview and step OG cards and discovery links', async () => {
  const overview = await fetchWorker('/w/askgina-os-v1');
  expect(overview.status).toBe(200);
  expect(overview.headers.get('content-type')).toContain('text/html');
  const overviewBody = await overview.text();
  expect(overviewBody).toContain('og:image');
  expect(overviewBody).toContain('https://reader.test/og-askgina-os-v1.png');
  expect(overview.headers.get('link')).toContain('/.well-known/api-catalog');
  expect(overview.headers.get('link')).toContain('/.well-known/ard.json');

  const step = await fetchWorker('/w/askgina-os-v1?step=start-here');
  expect(step.status).toBe(200);
  const stepBody = await step.text();
  expect(stepBody).toContain('https://reader.test/og/askgina-os-v1/start-here.png');
  expect(step.headers.get('link')).toContain('/.well-known/api-catalog');
  expect(step.headers.get('link')).toContain('/.well-known/ard.json');
});

test('passes through assets and OG images', async () => {
  const assets = await fetchWorker('/assets/app.js');
  expect(assets.status).toBe(200);
  expect(await assets.text()).toBe('asset:/assets/app.js');

  const og = await fetchWorker('/og-askgina-os-v1.png');
  expect(og.status).toBe(200);
  expect(await og.text()).toBe('asset:/og-askgina-os-v1.png');

  const card = await fetchWorker('/og/askgina-os-v1/start-here.png');
  expect(card.status).toBe(200);
  expect(await card.text()).toBe('asset:/og/askgina-os-v1/start-here.png');
});

test('returns a plain or Markdown 404 for unknown paths', async () => {
  const plain = await fetchWorker('/nope');
  expect(plain.status).toBe(404);
  expect(await plain.text()).toBe('Not found.');

  const markdown = await fetchWorker('/nope', { headers: { accept: 'text/markdown' } });
  expect(markdown.status).toBe(404);
  expect(markdown.headers.get('content-type')).toContain('text/markdown');
  expect(await markdown.text()).toContain('# 404 Not Found');
});
