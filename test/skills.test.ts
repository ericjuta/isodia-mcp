import { expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ICON_CATALOG } from '../src/core/icons';
import { operationSchema } from '../src/core/operations';
import { svgToPng } from '../src/core/png';
import { createMcpServer } from '../src/server/mcp';
import { openSqlite } from '../src/server/sqlite';
import { Store } from '../src/server/store';

const ROOT = join(import.meta.dir, '..');
const SKILLS = ['isodia-diagram', 'isodia-walkthrough'];
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
const REFERENCE = read('skills/isodia-diagram/references/icons-and-ops.md');

function files(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((path) => statSync(join(dir, path)).isFile())
    .sort();
}

// Everywhere the docs quote a count of tools, operations or icons.
const prose = () => [REFERENCE, read('skills/isodia-diagram/SKILL.md'), read('README.md')].join('\n');

function section(heading: RegExp): string {
  const start = REFERENCE.search(heading);
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = REFERENCE.slice(start);
  const end = rest.indexOf('\n## ', 1);
  return end === -1 ? rest : rest.slice(0, end);
}

test('each skill has matching frontmatter and every reference it names', () => {
  for (const skill of SKILLS) {
    const text = read(`skills/${skill}/SKILL.md`);
    const frontmatter = text.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? '';
    expect(frontmatter).toMatch(new RegExp(`^name: ${skill}$`, 'm'));
    expect(frontmatter).toMatch(/^description: \S/m);
    for (const [ref] of text.matchAll(/references\/[\w.-]+\.md/g)) {
      expect(statSync(join(ROOT, 'skills', skill, ref)).isFile()).toBe(true);
    }
  }
});

test('the diagram skill reference lists exactly the MCP tools the server registers', async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'skills-test', version: '0.0.0' });
  await Promise.all([
    createMcpServer(new Store(openSqlite(':memory:')), {
      publicUrl: 'https://diagrams.test',
      rasterize: svgToPng
    }).connect(serverTransport),
    client.connect(clientTransport)
  ]);
  const registered = (await client.listTools()).tools.map((tool) => tool.name).sort();
  const listed = [...section(/^## MCP tools/m).matchAll(/^\d+\. `([a-z_]+)`/gm)].map((m) => m[1]).sort();
  expect(listed).toEqual(registered);
  for (const [, n] of prose().matchAll(/(\d+) MCP tools/g)) expect(Number(n)).toBe(registered.length);
  await client.close();
});

test('the diagram skill reference lists exactly the edit operations and icons', () => {
  const ops = operationSchema.options.map((option) => option.shape.op.value).sort();
  const listedOps = [...section(/^## `edit_diagram` operations/m).matchAll(/^- `([a-z_]+)`:/gm)]
    .map((m) => m[1])
    .sort();
  expect(listedOps).toEqual(ops);

  const icons = ICON_CATALOG.map((icon) => icon.id).sort();
  const iconSection = section(/^## All \d+ bundled isometric icon IDs/m);
  const listedIcons = [...iconSection.matchAll(/`([a-z][a-z0-9-]*)`/g)]
    .map((m) => m[1])
    .filter((id) => !id.includes('/') && !id.endsWith('.ts'))
    .sort();
  expect(listedIcons).toEqual(icons);

  // The counts quoted in prose must match too.
  for (const [, n] of prose().matchAll(/(\d+) bundled (?:isometric )?icon IDs/g)) expect(Number(n)).toBe(icons.length);
  for (const [, n] of prose().matchAll(/all (\d+) (?:`edit_diagram` |edit )operation/gi)) expect(Number(n)).toBe(ops.length);
});

test('install-skills.sh copies both skills unchanged and replaces an earlier install', () => {
  const target = mkdtempSync(join(tmpdir(), 'isodia-skills-'));
  try {
    for (let run = 0; run < 2; run++) {
      const result = Bun.spawnSync(['sh', join(ROOT, 'scripts/install-skills.sh'), target]);
      expect(result.exitCode).toBe(0);
    }
    expect(readdirSync(target).sort()).toEqual(SKILLS);
    for (const skill of SKILLS) {
      const source = join(ROOT, 'skills', skill);
      const installed = join(target, skill);
      expect(files(installed)).toEqual(files(source));
      for (const path of files(source)) {
        expect(readFileSync(join(installed, path), 'utf8')).toBe(readFileSync(join(source, path), 'utf8'));
      }
    }
  } finally {
    rmSync(target, { recursive: true, force: true });
  }
});
