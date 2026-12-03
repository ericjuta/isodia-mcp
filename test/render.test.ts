import { expect, test } from 'bun:test';
import { applyOperations, emptyModel } from '../src/core/model';
import { connectorPath } from '../src/core/path';
import { svgToPng } from '../src/core/png';
import { PNG_MAX_PIXELS, renderScene, renderViewSvg, resolvePngWidth, tileCenter } from '../src/core/render';
import type { Coords, View } from '../src/core/types';

const row = (via?: Coords[]): View =>
  applyOperations(emptyModel('Row'), undefined, [
    { op: 'add_item', name: 'A', tile: { x: 0, y: 0 } },
    { op: 'add_item', name: 'B', tile: { x: 3, y: 0 } },
    { op: 'connect', from: 'a', to: 'b', via }
  ]).model.views[0];

/** Path tiles in grid coordinates. */
function route(view: View): Coords[] {
  const path = connectorPath(view.connectors![0], view);
  return path.tiles.map((tile) => ({ x: path.origin.x - tile.x, y: path.origin.y - tile.y }));
}

test('a connector between two items in a row runs straight through the tiles between them', () => {
  expect(route(row())).toEqual([
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 3, y: 0 }
  ]);
});

test('a waypoint pulls the connector through its tile', () => {
  const tiles = route(row([{ x: 1, y: 3 }]));

  expect(tiles[0]).toEqual({ x: 0, y: 0 });
  expect(tiles).toContainEqual({ x: 1, y: 3 });
  expect(tiles.at(-1)).toEqual({ x: 3, y: 0 });
});

test('the rendered picture frames every item', () => {
  // A flat (non-isometric) icon lies on its tile instead of standing on it; it is framed too.
  const flatLogo = { id: 'logo', name: 'Logo', url: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAiIGhlaWdodD0iMTAiLz4=', isIsometric: false };
  const { model } = applyOperations({ ...emptyModel('Spread'), icons: [flatLogo] }, undefined, [
    { op: 'add_item', name: 'North', tile: { x: 12, y: 9 } },
    { op: 'add_item', name: 'South', tile: { x: -7, y: -15 } },
    { op: 'add_item', name: 'Flat', icon: 'logo', tile: { x: 8, y: -11 } }
  ]);
  const view = model.views[0];

  const { svg } = renderViewSvg(model, view);
  const [x, y, width, height] = /viewBox="([^"]+)"/.exec(svg)![1].split(' ').map(Number);

  // The projection: a tile is 141.5 x 81.9 on screen.
  for (const { tile } of view.items) {
    const screenX = 70.75 * (tile.x - tile.y);
    const screenY = -40.95 * (tile.x + tile.y);
    expect(screenX).toBeGreaterThan(x);
    expect(screenX).toBeLessThan(x + width);
    expect(screenY).toBeGreaterThan(y);
    expect(screenY).toBeLessThan(y + height);
  }
});

test('names with markup characters render as text, and the PNG has the requested width', async () => {
  const { model } = applyOperations(emptyModel('Escapes'), undefined, [
    { op: 'add_item', name: 'A <b> & "c"', tile: { x: 0, y: 0 } },
    { op: 'add_text', content: '</svg><script>', tile: { x: 0, y: 2 } }
  ]);

  const { svg } = renderViewSvg(model, model.views[0]);
  const png = Buffer.from(await svgToPng(svg, 640));

  expect(svg).toContain('A &lt;b&gt; &amp; &quot;c&quot;');
  expect(svg).not.toContain('<script>');
  expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
  expect(png.readUInt32BE(16)).toBe(640);
});

test('a connector label avoids sitting on an item tile', () => {
  // Items paint after connector labels, so a label on an item's tile disappears behind the icon.
  // A straight vertical run with an item parked on its middle tile is the shape that hit this.
  const { model } = applyOperations(emptyModel('Avoid'), undefined, [
    { op: 'add_item', name: 'A', tile: { x: 0, y: 0 } },
    { op: 'add_item', name: 'Middle', tile: { x: 0, y: 3 } },
    { op: 'add_item', name: 'B', tile: { x: 0, y: 6 } },
    { op: 'connect', from: 'a', to: 'b', label: 'flow' }
  ]);
  const view = model.views[0];

  const { svg } = renderViewSvg(model, view);
  const label = /<text x="(-?[\d.]+)" y="(-?[\d.]+)"[^>]*>flow<\/text>/.exec(svg)!;
  const labelAt = { x: Number(label[1]), y: Number(label[2]) };
  const centre = (tile: Coords): Coords => ({ x: 70.75 * (tile.x - tile.y), y: -40.95 * (tile.x + tile.y) });

  for (const { tile } of view.items) {
    const item = centre(tile);
    const onItem = Math.abs(item.x - labelAt.x) <= 1 && Math.abs(item.y - labelAt.y) <= 40;
    expect(onItem).toBe(false);
  }
});

test('two connector labels never share a tile', () => {
  // Stacked labels: two connectors with the same route pick the same middle tile, and the later
  // box hides the earlier one. Each label must land on its own tile.
  const { model } = applyOperations(emptyModel('Stacked'), undefined, [
    { op: 'add_item', name: 'A', tile: { x: 0, y: 0 } },
    { op: 'add_item', name: 'B', tile: { x: 0, y: 8 } },
    { op: 'connect', from: 'a', to: 'b', label: 'first' },
    { op: 'connect', from: 'a', to: 'b', label: 'second' }
  ]);

  const { svg } = renderViewSvg(model, model.views[0]);
  const positions = [...svg.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)"[^>]*>(first|second)<\/text>/g)].map(
    (match) => `${match[1]},${match[2]}`
  );

  expect(positions).toHaveLength(2);
  expect(new Set(positions).size).toBe(2);
});

test('an empty or whitespace-only label leaves the picture intact', async () => {
  // A label wrapping to no lines once produced rect x="Infinity" width="-Infinity", which made the
  // whole viewBox NaN: every item disappeared, not just the label.
  const { model } = applyOperations(emptyModel('Blank labels'), undefined, [
    { op: 'add_item', name: 'A', tile: { x: 0, y: 0 } },
    { op: 'add_item', name: 'B', tile: { x: 3, y: 0 } },
    { op: 'connect', from: 'a', to: 'b', label: '   ' },
    { op: 'add_text', content: '  ', tile: { x: 0, y: 3 } }
  ]);

  const { svg } = renderViewSvg(model, model.views[0]);

  expect(svg).not.toMatch(/NaN|Infinity/);
  expect(svg).toMatch(/viewBox="-?[\d.]+ -?[\d.]+ [\d.]+ [\d.]+"/);
  // The items themselves still render.
  expect(svg).toContain('>A</text>');
  expect(svg).toContain('>B</text>');
  expect(Buffer.from(await svgToPng(svg, 640)).subarray(1, 4).toString('latin1')).toBe('PNG');
});

test('resolvePngWidth adapts to the view canvas and enforces the pixel ceiling on tall views', () => {
  // Small view clamps up to 1600; medium view matches natural 1:1 width; dense view clamps to 3200.
  expect(resolvePngWidth(364, 244)).toBe(1600);
  expect(resolvePngWidth(1919, 1145)).toBe(1919);
  expect(resolvePngWidth(2768, 1637)).toBe(2768);
  expect(resolvePngWidth(4396, 2579)).toBe(3200);

  // Explicit widths up to 4800 are honoured when total pixels stay within PNG_MAX_PIXELS.
  expect(resolvePngWidth(4396, 2579, 800)).toBe(800);
  expect(resolvePngWidth(4396, 2579, 4396)).toBe(4396);
  const wideCapped = resolvePngWidth(4396, 2579, 4800);
  expect(wideCapped).toBeLessThan(4800);
  expect(wideCapped * Math.round((wideCapped * 2579) / 4396)).toBeLessThanOrEqual(PNG_MAX_PIXELS);

  // An extreme tall aspect ratio is capped by the pixel ceiling for both default and explicit requests.
  const tallDefault = resolvePngWidth(400, 4000);
  const tallExplicit = resolvePngWidth(400, 4000, 4800);
  expect(tallDefault).toBe(tallExplicit);
  expect(tallDefault).toBeLessThan(1600);
  expect(tallDefault * Math.round((tallDefault * 4000) / 400)).toBeLessThanOrEqual(PNG_MAX_PIXELS);
});

test('a connector search box does not bloat scene bounds or pull the diagram off-centre', () => {
  // A* pads the search rectangle around a connector's anchors (and widens it further around
  // obstacles). That invisible search area must not extend scene bounds beyond the items and
  // visited route tiles.
  const base = applyOperations(emptyModel('Centered'), undefined, [
    { op: 'add_item', name: 'Start', tile: { x: 0, y: 6 } },
    { op: 'add_item', name: 'Wall A', tile: { x: 1, y: 4 } },
    { op: 'add_item', name: 'Wall B', tile: { x: 2, y: 4 } },
    { op: 'add_item', name: 'End', tile: { x: 3, y: 2 } }
  ]).model;
  const connected = applyOperations(base, undefined, [{ op: 'connect', from: 'start', to: 'end' }]).model;

  const baseBounds = renderScene(base, base.views[0]).bounds;
  const connectedBounds = renderScene(connected, connected.views[0]).bounds;

  // Every route tile stays inside the items' own footprint, so adding the connector cannot push
  // the outer bounds out by hundreds of pixels of empty search-grid margin.
  expect(baseBounds.minX - connectedBounds.minX).toBeLessThan(20);
  expect(connectedBounds.maxX - baseBounds.maxX).toBeLessThan(20);
  expect(baseBounds.minY - connectedBounds.minY).toBeLessThan(20);
  expect(connectedBounds.maxY - baseBounds.maxY).toBeLessThan(20);
});

test('a connector waypoint extending outside its items is still fully framed', () => {
  const { model } = applyOperations(emptyModel('Detour'), undefined, [
    { op: 'add_item', name: 'A', tile: { x: 0, y: 0 } },
    { op: 'add_item', name: 'B', tile: { x: 3, y: 0 } },
    { op: 'connect', from: 'a', to: 'b', via: [{ x: 1, y: 6 }] }
  ]);
  const view = model.views[0];
  const { bounds } = renderScene(model, view);
  const waypoint = tileCenter({ x: 1, y: 6 });

  // Waypoint centre plus outer casing stroke radius must lie inside the computed scene bounds.
  expect(bounds.minX).toBeLessThan(waypoint.x - 5);
  expect(bounds.maxX).toBeGreaterThan(waypoint.x + 5);
  expect(bounds.minY).toBeLessThan(waypoint.y - 3);
  expect(bounds.maxY).toBeGreaterThan(waypoint.y + 3);
});
