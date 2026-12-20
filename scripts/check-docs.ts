import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { INDEX_TARGETS, renderIndex } from './docs-index';

function fenceState(line: string, fence: string | null): { fence: string | null; changed: boolean } {
  const match = /^\s*(`{3,}|~{3,})/.exec(line);
  if (!match) return { fence, changed: false };
  if (fence === null) return { fence: match[1][0], changed: true };
  if (match[1][0] === fence) return { fence: null, changed: true };
  return { fence, changed: true };
}

function markdownHeadings(text: string): string[] {
  const headings: string[] = [];
  let fence: string | null = null;
  for (const line of text.split(/\r?\n/)) {
    const next = fenceState(line, fence);
    if (next.changed) {
      fence = next.fence;
      continue;
    }
    if (fence !== null) continue;
    const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) headings.push(heading[1]);
  }
  return headings;
}

function headingSlug(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

export function checkMarkdownLinks(root: string, files: string[]): string[] {
  const issues: string[] = [];
  const slugCache = new Map<string, Set<string>>();

  const slugsFor = (relFile: string): Set<string> => {
    let slugs = slugCache.get(relFile);
    if (!slugs) {
      const text = readFileSync(join(root, relFile), 'utf8');
      slugs = new Set(markdownHeadings(text).map(headingSlug));
      slugCache.set(relFile, slugs);
    }
    return slugs;
  };

  for (const file of files) {
    if (file.split(/[\\/]/).some((segment) => segment === '_templates' || (segment.startsWith('.') && segment !== '.' && segment !== '..'))) continue;
    const full = join(root, file);
    if (!existsSync(full) || !statSync(full).isFile()) {
      issues.push(`${file}: missing file`);
      continue;
    }
    const lines = readFileSync(full, 'utf8').split(/\r?\n/);
    let fence: string | null = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const next = fenceState(line, fence);
      if (next.changed) {
        fence = next.fence;
        continue;
      }
      if (fence !== null) continue;
      for (const match of line.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
        const raw = match[1].trim();
        if (!raw) continue;
        let target: string;
        if (raw.startsWith('<')) {
          const end = raw.indexOf('>');
          target = end === -1 ? raw.slice(1) : raw.slice(1, end);
        } else {
          target = raw.split(/\s+/)[0];
        }
        if (!target) continue;
        if (/^(?:https?:|mailto:|data:|tel:)/.test(target)) continue;

        const hashIndex = target.indexOf('#');
        const rawPath = hashIndex === -1 ? target : target.slice(0, hashIndex);
        const rawAnchor = hashIndex === -1 ? '' : target.slice(hashIndex + 1);
        let pathPart = rawPath;
        let anchor = rawAnchor;
        try {
          pathPart = decodeURIComponent(rawPath);
        } catch {
          // Keep the raw path when it is not valid percent-encoding.
        }
        try {
          anchor = decodeURIComponent(rawAnchor);
        } catch {
          // Keep the raw anchor when it is not valid percent-encoding.
        }

        const targetRel = pathPart === ''
          ? file
          : relative(root, resolve(root, dirname(file), pathPart)).split('\\').join('/');
        const targetFull = join(root, targetRel);
        if (!existsSync(targetFull)) {
          issues.push(`${file}:${i + 1}: broken link ${target}`);
          continue;
        }
        if (anchor !== '' && targetRel.endsWith('.md')) {
          if (!slugsFor(targetRel).has(headingSlug(anchor))) {
            issues.push(`${file}:${i + 1}: missing anchor ${target}`);
          }
        }
      }
    }
  }
  return issues;
}

function markdownFiles(root: string, relDir: string): string[] {
  const base = join(root, relDir);
  if (!existsSync(base)) return [];
  const out: string[] = [];
  const visit = (dir: string): void => {
    for (const dirent of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, dirent.name);
      if (dirent.isDirectory()) visit(full);
      else if (dirent.isFile() && dirent.name.endsWith('.md')) {
        out.push(relative(root, full).split('\\').join('/'));
      }
    }
  };
  visit(base);
  return out.sort();
}

export function checkDocs(root: string): string[] {
  const issues: string[] = [];
  const cache = new Map<string, string | undefined>();
  const missing = new Set<string>();

  const get = (rel: string): string | undefined => {
    if (!cache.has(rel)) {
      const full = join(root, rel);
      cache.set(rel, existsSync(full) && statSync(full).isFile() ? readFileSync(full, 'utf8') : undefined);
    }
    return cache.get(rel);
  };
  const need = (rel: string): string | undefined => {
    const text = get(rel);
    if (text === undefined && !missing.has(rel)) {
      missing.add(rel);
      issues.push(`${rel}: missing`);
    }
    return text;
  };

  // 1. Relative Markdown links.
  const linkFiles = [
    'README.md',
    'DESIGN.md',
    'AGENTS.md',
    'CONTEXT.md',
    ...markdownFiles(root, 'docs').filter((file) => !file.split('/').includes('_templates')),
    ...markdownFiles(root, 'skills')
  ];
  issues.push(...checkMarkdownLinks(root, linkFiles));

  // 2. Generated indexes are fresh.
  for (const relDir of INDEX_TARGETS) {
    const rel = `${relDir}/_index.md`;
    const actual = get(rel);
    if (actual === undefined) {
      if (!missing.has(rel)) {
        missing.add(rel);
        issues.push(`${rel}: missing; run bun run docs:index`);
      }
      continue;
    }
    if (actual !== renderIndex(root, relDir)) {
      issues.push(`${rel}: stale; run bun run docs:index`);
    }
  }

  // 3. Contract inputs resolve.
  for (const contract of ['CONTEXT.md', 'docs/CONTEXT.md', 'docs/engineering/CONTEXT.md', 'skills/CONTEXT.md']) {
    const text = need(contract);
    if (text === undefined) continue;
    const lines = text.split(/\r?\n/);
    let inInputs = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^##\s+Inputs\s*$/.test(line)) {
        inInputs = true;
        continue;
      }
      if (inInputs && /^##\s+/.test(line)) {
        inInputs = false;
        continue;
      }
      if (!inInputs) continue;
      if (line.trim().toLowerCase().startsWith('do not load')) continue;
      for (const tokenMatch of line.matchAll(/`([^`]+)`/g)) {
        const token = tokenMatch[1].trim();
        if (!(token.includes('/') || /\.\w+$/.test(token) || token.startsWith('.'))) continue;
        const resolved = resolve(root, dirname(contract), token);
        if (!existsSync(resolved)) {
          issues.push(`${contract}:${i + 1}: unresolved input ${token}`);
        }
      }
    }
  }

  // 4. Engineering records have a Status line near the top.
  const engineeringDir = join(root, 'docs/engineering');
  if (existsSync(engineeringDir)) {
    for (const dirent of readdirSync(engineeringDir, { withFileTypes: true })) {
      if (!dirent.isFile() || !dirent.name.endsWith('.md')) continue;
      if (dirent.name === 'CONTEXT.md' || dirent.name === '_index.md') continue;
      const rel = `docs/engineering/${dirent.name}`;
      const text = get(rel);
      if (text === undefined) continue;
      const head = text.split(/\r?\n/).slice(0, 5).join('\n');
      if (!/Status:/.test(head)) issues.push(`${rel}: missing Status: in first 5 lines`);
    }
  }

  // 5. Node floors.
  const pkgText = need('package.json');
  if (pkgText !== undefined) {
    try {
      const pkg = JSON.parse(pkgText) as { engines?: { node?: string } };
      if (pkg.engines?.node !== '>=22.12.0') issues.push('package.json: engines.node must be >=22.12.0');
    } catch {
      issues.push('package.json: invalid JSON');
    }
  }

  const cfPkgText = need('node_modules/cf/package.json');
  if (cfPkgText !== undefined) {
    try {
      const pkg = JSON.parse(cfPkgText) as { engines?: { node?: string } };
      const engines = pkg.engines?.node ?? '';
      const floors = [...engines.matchAll(/\^(\d+\.\d+)\.\d+/g)].map((match) => match[1]);
      if (floors.join(',') !== '22.23,24.22,26.12') {
        issues.push('node_modules/cf/package.json: expected Node floors 22.23, 24.22, 26.12');
      }
    } catch {
      issues.push('node_modules/cf/package.json: invalid JSON');
    }
  }

  const vitePkgText = need('node_modules/vite/package.json');
  if (vitePkgText !== undefined) {
    try {
      const pkg = JSON.parse(vitePkgText) as { engines?: { node?: string } };
      const engines = pkg.engines?.node ?? '';
      const floors = [...engines.matchAll(/(\d+)\.(\d+)/g)].map((match) => `${match[1]}.${match[2]}`);
      if (!floors.includes('22.12')) issues.push('node_modules/vite/package.json: expected Node minimum 22.12');
    } catch {
      issues.push('node_modules/vite/package.json: invalid JSON');
    }
  }

  const allowedNode: Record<string, true> = { '22.12': true, '22.23': true, '24.22': true, '26.12': true };
  const requiredNode: Record<string, string[]> = {
    'README.md': ['22.12', '22.23', '24.22', '26.12'],
    'docs/getting-started.md': ['22.12'],
    'docs/cloudflare.md': ['22.23', '24.22', '26.12'],
    'skills/isodia-diagram/SKILL.md': ['22.12', '22.23', '24.22', '26.12'],
    'skills/isodia-walkthrough/SKILL.md': ['22.12', '22.23', '24.22', '26.12'],
    'scripts/worker-runtime-check.ts': ['22.23', '24.22', '26.12'],
    '.github/workflows/ci.yml': ['node-version: 24', '22.23']
  };
  for (const [file, required] of Object.entries(requiredNode)) {
    const text = need(file);
    if (text === undefined) continue;
    for (const match of text.matchAll(/Node\.js\s+(\d+\.\d+)/g)) {
      if (!allowedNode[match[1]]) issues.push(`${file}: unexpected Node.js ${match[1]}`);
    }
    if (text.includes('22.18')) issues.push(`${file}: stale Node.js 22.18`);
    for (const needle of required) {
      if (!text.includes(needle)) issues.push(`${file}: missing ${needle}`);
    }
  }

  // 6. Ports.
  const configText = need('src/server/config.ts');
  if (configText !== undefined) {
    const apiPort = /env\.PORT \?\? (\d+)/.exec(configText)?.[1];
    const webPort = /env\.ISODIA_WEB_PORT \?\? (\d+)/.exec(configText)?.[1];
    if (apiPort !== '4400') issues.push('src/server/config.ts: expected API port 4400');
    if (webPort !== '4401') issues.push('src/server/config.ts: expected web port 4401');
    for (const doc of ['README.md', 'docs/getting-started.md']) {
      const text = need(doc);
      if (text === undefined) continue;
      for (const port of ['4400', '4401']) {
        if (!text.includes(port)) issues.push(`${doc}: missing port ${port}`);
      }
    }
  }

  // 7. Revision window.
  const storeText = need('src/server/store.ts');
  if (storeText !== undefined) {
    const window = /const REVISION_WINDOW = (\d+);/.exec(storeText)?.[1];
    if (!window) {
      issues.push('src/server/store.ts: REVISION_WINDOW not found');
    } else {
      const checks: [string, string][] = [
        ['README.md', `newest ${window} revisions`],
        ['skills/isodia-diagram/SKILL.md', `newest ${window} kept`],
        ['skills/isodia-diagram/references/icons-and-ops.md', `${window}-revision pruning`]
      ];
      for (const [file, needle] of checks) {
        const text = need(file);
        if (text !== undefined && !text.includes(needle)) issues.push(`${file}: missing "${needle}"`);
      }
    }
  }

  // 8. PNG limits.
  const renderText = need('src/core/render.ts');
  if (renderText !== undefined) {
    const readNumber = (name: string): number | undefined => {
      const match = new RegExp(`const ${name} = ([\\d_]+);`).exec(renderText);
      return match ? Number(match[1].replace(/_/g, '')) : undefined;
    };
    const widthMin = readNumber('PNG_WIDTH_MIN');
    const widthMax = readNumber('PNG_WIDTH_MAX');
    const defaultMin = readNumber('PNG_DEFAULT_MIN_WIDTH');
    const defaultMax = readNumber('PNG_DEFAULT_MAX_WIDTH');
    const pixels = readNumber('PNG_MAX_PIXELS');
    if (widthMin === undefined || widthMax === undefined || defaultMin === undefined || defaultMax === undefined || pixels === undefined) {
      issues.push('src/core/render.ts: PNG limit constants not found');
    } else {
      const defaultRange = `${defaultMin}–${defaultMax}`;
      const widthRange = `${widthMin}–${widthMax}`;
      const megapixels = pixels / 1_000_000;
      const checks: [string, string][] = [
        ['README.md', defaultRange],
        ['docs/using-isodia.md', defaultRange],
        ['skills/isodia-diagram/SKILL.md', defaultRange],
        ['skills/isodia-diagram/SKILL.md', widthRange],
        ['skills/isodia-diagram/references/icons-and-ops.md', `${defaultRange}px`],
        ['skills/isodia-diagram/references/icons-and-ops.md', `${widthMin}..${widthMax}`],
        ['skills/isodia-diagram/references/icons-and-ops.md', `${megapixels} MP`]
      ];
      for (const [file, needle] of checks) {
        const text = need(file);
        if (text !== undefined && !text.includes(needle)) issues.push(`${file}: missing "${needle}"`);
      }
    }
  }

  // 9. Walkthrough limits.
  const walkText = need('src/core/walkthrough.ts');
  if (walkText !== undefined) {
    const idMax = /walkthroughId = z\.string\(\)\.max\((\d+)\)/.exec(walkText)?.[1];
    const regexLiteral = /\.regex\((\/[^/\n]+\/)\)/.exec(walkText)?.[1];
    const bytesMatch = /const WALKTHROUGH_MAX_BYTES = ([\d_]+)\s*\*\s*([\d_]+)\s*\*\s*([\d_]+);/.exec(walkText);
    const articleMax = /const articleUrl = z\.string\(\)\.trim\(\)\.max\((\d+)\)/.exec(walkText)?.[1];
    const stepsMatch = /steps: z\.array\(stepSchema\)\.min\((\d+)\)\.max\((\d+)\)/.exec(walkText);
    const stepBlock = /const stepSchema = z\.strictObject\(\{([\s\S]*?)\}\);/.exec(walkText)?.[1];
    const titleMax = stepBlock ? /title: z\.string\(\)\.trim\(\)\.min\(1\)\.max\((\d+)\)/.exec(stepBlock)?.[1] : undefined;
    const bodyMax = stepBlock ? /body: z\.string\(\)\.trim\(\)\.min\(1\)\.max\((\d+)\)/.exec(stepBlock)?.[1] : undefined;
    if (!idMax || !regexLiteral || !bytesMatch || !articleMax || !stepsMatch || !titleMax || !bodyMax) {
      issues.push('src/core/walkthrough.ts: walkthrough limit constants not found');
    } else {
      const bytes = Number(bytesMatch[1].replace(/_/g, '')) * Number(bytesMatch[2].replace(/_/g, '')) * Number(bytesMatch[3].replace(/_/g, ''));
      const mib = bytes / (1024 * 1024);
      const minSteps = stepsMatch[1];
      const maxSteps = stepsMatch[2];
      const skill = need('skills/isodia-walkthrough/SKILL.md');
      if (skill !== undefined) {
        const checks = [
          regexLiteral,
          `max ${idMax} chars`,
          `${minSteps} to ${maxSteps}`,
          `max ${articleMax} chars`,
          `${mib} MiB`,
          `at most ${titleMax} chars`,
          `at most ${bodyMax} chars`
        ];
        for (const needle of checks) {
          if (!skill.includes(needle)) issues.push(`skills/isodia-walkthrough/SKILL.md: missing "${needle}"`);
        }
      }
      const guide = need('docs/walkthroughs.md');
      if (guide !== undefined) {
        const checks = [
          `${minSteps}–${maxSteps}`,
          titleMax,
          bodyMax,
          articleMax,
          `${mib} MiB`,
          regexLiteral
        ];
        for (const needle of checks) {
          if (!guide.includes(needle)) issues.push(`docs/walkthroughs.md: missing "${needle}"`);
        }
      }
    }
  }

  // 10. Palette and defaults.
  const themeText = need('src/core/theme.ts');
  const typesText = need('src/core/types.ts');
  if (themeText !== undefined && typesText !== undefined) {
    const paletteBlock = /export const PALETTE = \[([\s\S]*?)\];/.exec(themeText)?.[1] ?? '';
    const palette = [...paletteBlock.matchAll(/name: '([^']+)'/g)].map((match) => match[1]);
    const expectedPalette = ['blue', 'purple', 'yellow', 'red', 'orange', 'green', 'teal', 'slate'];
    if (palette.join(',') !== expectedPalette.join(',')) {
      issues.push('src/core/theme.ts: unexpected PALETTE order');
    }
    const region = /export const REGION_COLOR = '([^']+)';/.exec(themeText)?.[1];
    const connector = /export const CONNECTOR_COLOR = '([^']+)';/.exec(themeText)?.[1];
    if (region !== 'blue') issues.push('src/core/theme.ts: expected REGION_COLOR blue');
    if (connector !== 'slate') issues.push('src/core/theme.ts: expected CONNECTOR_COLOR slate');
    const stylesBlock = /export const CONNECTOR_STYLES = \[([^\]]*)\]/.exec(typesText)?.[1] ?? '';
    const styles = [...stylesBlock.matchAll(/'([^']+)'/g)].map((match) => match[1]);
    if (styles.join(',') !== 'SOLID,DOTTED,DASHED') issues.push('src/core/types.ts: unexpected CONNECTOR_STYLES');
    const reference = need('skills/isodia-diagram/references/icons-and-ops.md');
    if (reference !== undefined) {
      let cursor = -1;
      for (const name of expectedPalette) {
        const index = reference.indexOf(name, cursor + 1);
        if (index === -1) {
          issues.push(`skills/isodia-diagram/references/icons-and-ops.md: palette name ${name} missing or out of order`);
          break;
        }
        cursor = index;
      }
      if (!reference.includes('regions default to `blue`')) {
        issues.push('skills/isodia-diagram/references/icons-and-ops.md: missing "regions default to `blue`"');
      }
      if (!reference.includes('connectors default to `slate`')) {
        issues.push('skills/isodia-diagram/references/icons-and-ops.md: missing "connectors default to `slate`"');
      }
      for (const style of ['SOLID', 'DOTTED', 'DASHED']) {
        if (!reference.includes(style)) {
          issues.push(`skills/isodia-diagram/references/icons-and-ops.md: missing style ${style}`);
        }
      }
    }
  }

  // 11. Token guard.
  const apiText = need('src/server/api.ts');
  if (apiText !== undefined) {
    const guardedBlock = /for \(const path of \[([^\]]*)\]\)/.exec(apiText)?.[1];
    const guardedPaths = guardedBlock ? [...guardedBlock.matchAll(/'([^']+)'/g)].map((match) => match[1]) : [];
    if (guardedPaths.length === 0 || !guardedPaths.includes('/mcp')) {
      issues.push('src/server/api.ts: guarded paths array not found');
    }
    const cloudflareDoc = need('docs/cloudflare.md');
    if (cloudflareDoc !== undefined) {
      if (!cloudflareDoc.includes('API and `/mcp` answer `503`')) {
        issues.push('docs/cloudflare.md: missing "API and `/mcp` answer `503`"');
      }
      if (cloudflareDoc.includes('editor, API and MCP answer `503`')) {
        issues.push('docs/cloudflare.md: still says "editor, API and MCP answer `503`"');
      }
    }
    const readme = need('README.md');
    if (readme !== undefined && !readme.includes('answers `503` on the API and `/mcp`')) {
      issues.push('README.md: missing "answers `503` on the API and `/mcp`"');
    }
    const cfConfig = need('cloudflare.config.ts');
    if (cfConfig !== undefined && !cfConfig.includes('Bearer token for the API and MCP')) {
      issues.push('cloudflare.config.ts: missing "Bearer token for the API and MCP"');
    }
  }

  // 12. HTTP API routes are listed in the README.
  if (apiText !== undefined) {
    const routes = new Set<string>();
    for (const match of apiText.matchAll(/app\.(?:get|post|put|delete|patch)\(\s*'([^']+)'/g)) {
      if (!match[1].endsWith('/*')) routes.add(match[1]);
    }
    for (const route of ['/api/walkthroughs/:id', '/w/:id', '/w/:id/embed']) routes.add(route);
    const normalizedRoutes = new Set([...routes].map((route) => route.replace(/:[A-Za-z]+/g, ':*')));
    const readme = need('README.md');
    if (readme !== undefined) {
      const heading = /^## HTTP API\s*$/m.exec(readme);
      if (!heading) {
        issues.push('README.md: missing ## HTTP API section');
      } else {
        const rest = readme.slice(heading.index + heading[0].length);
        const next = /^## /m.exec(rest);
        const section = next ? rest.slice(0, next.index) : rest;
        const normalizedSection = section.replace(/:[A-Za-z]+/g, ':*');
        for (const route of [...normalizedRoutes].sort()) {
          if (!normalizedSection.includes(route)) {
            issues.push(`README.md: HTTP API section missing route ${route}`);
          }
        }
        if (!section.includes('/w/:id.md')) {
          issues.push('README.md: HTTP API section missing /w/:id.md');
        }
      }
    }
  }

  // 13. Bundle size.
  const cloudflareDoc = need('docs/cloudflare.md');
  if (cloudflareDoc !== undefined) {
    if (!cloudflareDoc.includes('4,520,359')) issues.push('docs/cloudflare.md: missing bundle size 4,520,359');
    if (!cloudflareDoc.includes('1,650,253')) issues.push('docs/cloudflare.md: missing gzip size 1,650,253');
  }
  for (const file of ['README.md', ...markdownFiles(root, 'docs'), ...markdownFiles(root, 'skills')]) {
    const text = get(file);
    if (text?.includes('4.4 MiB')) issues.push(`${file}: stale 4.4 MiB bundle size`);
  }
  const releaseVerification = need('docs/engineering/release-verification.md');
  if (releaseVerification !== undefined && !releaseVerification.includes('../cloudflare.md#not-proven-yet')) {
    issues.push('docs/engineering/release-verification.md: missing ../cloudflare.md#not-proven-yet');
  }

  // 14. NOTICE covers the Worker renderer.
  const notice = need('NOTICE.md');
  if (notice !== undefined) {
    for (const needle of ['@resvg/resvg-wasm', 'MPL-2.0', 'github.com/yisibl/resvg-js']) {
      if (!notice.includes(needle)) issues.push(`NOTICE.md: missing ${needle}`);
    }
  }

  // 15. Reader Worker routes are documented.
  const readerText = need('src/worker/reader.ts');
  if (readerText !== undefined) {
    const readerPaths = new Set(
      [...readerText.matchAll(/pathname === '([^']+)'/g)].map((match) => match[1]).filter((path) => path !== '/')
    );
    const cloudflareDoc = need('docs/cloudflare.md');
    if (cloudflareDoc !== undefined) {
      for (const path of [...readerPaths].sort()) {
        if (!cloudflareDoc.includes(path)) issues.push(`docs/cloudflare.md: missing reader route ${path}`);
      }
      for (const needle of [
        'src/worker/reader.ts',
        'deploy/askgina-os-walkthrough',
        'app.notion.com',
        'www.notion.so',
        'og-askgina-os-v1.png',
        'og/askgina-os-v1'
      ]) {
        if (!cloudflareDoc.includes(needle)) issues.push(`docs/cloudflare.md: missing ${needle}`);
      }
    }
  }

  // 16. The CI parse pass is documented.
  const ciText = need('.github/workflows/ci.yml');
  if (ciText !== undefined && !ciText.includes('bun build --target=bun --no-bundle')) {
    issues.push('.github/workflows/ci.yml: missing bun build --target=bun --no-bundle');
  }
  if (releaseVerification !== undefined) {
    if (!releaseVerification.includes('bun build --target=bun --no-bundle')) {
      issues.push('docs/engineering/release-verification.md: missing bun build --target=bun --no-bundle');
    }
    if (!releaseVerification.includes('also run by CI')) {
      issues.push('docs/engineering/release-verification.md: missing "also run by CI"');
    }
  }

  return issues;
}

if (import.meta.main) {
  const issues = checkDocs(process.cwd());
  if (issues.length > 0) {
    for (const issue of issues) console.log(`fail: ${issue}`);
    process.exit(1);
  }
  console.log('pass');
}
