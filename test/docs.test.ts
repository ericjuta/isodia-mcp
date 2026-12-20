import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkDocs, checkMarkdownLinks } from '../scripts/check-docs';
import { renderIndex } from '../scripts/docs-index';

const ROOT = join(import.meta.dir, '..');

test('documentation checks pass', () => {
  expect(checkDocs(ROOT)).toEqual([]);
});

test('renderIndex lists titles, descriptions and statuses', () => {
  const root = mkdtempSync(join(tmpdir(), 'isodia-docs-index-'));
  try {
    mkdirSync(join(root, 'docs/engineering'), { recursive: true });
    writeFileSync(join(root, 'docs/a.md'), '# Alpha guide\n\nFirst paragraph about alpha.\n');
    writeFileSync(
      join(root, 'docs/engineering/r.execplan.md'),
      '# Record title\n\nStatus: verified · Last updated: 2026-12-20\n'
    );
    expect(renderIndex(root, 'docs')).toContain('- [Alpha guide](a.md) - First paragraph about alpha.');
    const engineering = renderIndex(root, 'docs/engineering');
    expect(engineering).toContain('- [Record title](r.execplan.md)');
    expect(engineering).toContain('(verified)');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('renderIndex uses the purpose paragraph and early Status line for records', () => {
  const root = mkdtempSync(join(tmpdir(), 'isodia-docs-index-status-'));
  try {
    mkdirSync(join(root, 'docs/engineering'), { recursive: true });
    writeFileSync(
      join(root, 'docs/engineering/r.execplan.md'),
      [
        '# Record title',
        '',
        'Status: verified · Last updated: 2026-12-20',
        '',
        '## Purpose',
        '',
        'Summarize the verified record for the index.'
      ].join('\n')
    );
    expect(renderIndex(root, 'docs/engineering')).toContain(
      '- [Record title](r.execplan.md) - Summarize the verified record for the index. (verified)'
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('renderIndex strips Markdown links and truncates descriptions at word boundaries', () => {
  const root = mkdtempSync(join(tmpdir(), 'isodia-docs-index-links-'));
  try {
    mkdirSync(join(root, 'docs/engineering'), { recursive: true });
    writeFileSync(
      join(root, 'docs/engineering/link.execplan.md'),
      [
        '# Linked record',
        '',
        'Status: verified · Last updated: 2026-12-20',
        '',
        'See [Map](walkthrough-wayfinder.md) for details.'
      ].join('\n')
    );
    writeFileSync(
      join(root, 'docs/engineering/long.execplan.md'),
      [
        '# Long record',
        '',
        'Status: verified · Last updated: 2026-12-20',
        '',
        `Follow [Map](walkthrough-wayfinder.md) ${'word '.repeat(40)}end.`
      ].join('\n')
    );
    const engineering = renderIndex(root, 'docs/engineering');
    expect(engineering).toContain('- [Linked record](link.execplan.md) - See Map for details. (verified)');
    const longLine = engineering.split('\n').find((line) => line.startsWith('- [Long record]')) ?? '';
    const description = longLine.slice(longLine.indexOf(') - ') + 4).replace(/ \(verified\)$/, '');
    expect(description.endsWith('…')).toBe(true);
    expect(description.length).toBeLessThanOrEqual(161);
    expect(description).not.toContain('](');
    expect(description).not.toContain('[');
    expect(description.slice(0, -1)).toMatch(/^Follow Map(?: word)*$/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('checkMarkdownLinks reports broken targets and anchors only', () => {
  const root = mkdtempSync(join(tmpdir(), 'isodia-docs-links-'));
  try {
    writeFileSync(join(root, 'b.md'), '# Beta\n\n## Beta section\n');
    writeFileSync(
      join(root, 'a.md'),
      '# A\n\n[good](b.md)\n[missing file](missing.md)\n[missing anchor](b.md#nope)\n'
    );
    const issues = checkMarkdownLinks(root, ['a.md']);
    expect(issues).toHaveLength(2);
    expect(issues.some((issue) => issue.includes('missing.md'))).toBe(true);
    expect(issues.some((issue) => issue.includes('b.md#nope'))).toBe(true);
    expect(issues.some((issue) => issue.includes('b.md') && !issue.includes('b.md#nope'))).toBe(false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
