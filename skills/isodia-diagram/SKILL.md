---
name: isodia-diagram
description: Build, edit, lay out, visually inspect, and share isometric architecture diagrams using isodia-mcp (MCP server tools or local src/core model and PNG/SVG renderer). Use when drawing system diagrams, creating multi-view Isoflow JSON models, converting architecture notes into diagrams, or inspecting rendered diagram PNGs.
---

# Isodia Diagram Skill

Use this skill to author, lay out, render, and share isometric architecture diagrams with `isodia-mcp`. Diagrams use the open Isoflow JSON format: one project holds a shared catalog of `items` (components with names, icons, and notes) plus one or more `views` that place a subset of those items on an integer tile grid.

Requires [Bun](https://bun.com/docs/installation) and [Node.js](https://nodejs.org/en/download) 22.12+ (22.23+, 24.22+ or 26.12+ for the Cloudflare `cf` CLI) with dependencies installed (`bun install --frozen-lockfile` in your `isodia-mcp` checkout).

## Core modeling rules

1. **One question per view:** Do not cram every system and edge into one cluttered canvas. Create focused views for distinct flows or audiences (`manage_views` with `action: "create"`, optionally `copyFrom`). Components keep shared names and notes across views.
2. **Generic isometric icons only:** Bundled icons are generic nouns (`server`, `database`, `queue`, `gateway`, `bucket`, `shield`, etc.) with no vendor logos. Put product names in `item.name` (for example `Postgres` with `icon: "database"`). Look up icons via `search_icons` (which maps product names like `postgres` or `s3` to the right noun) or consult `references/icons-and-ops.md`.
3. **Tile grid geometry:** Tiles are integer `{x, y}`. On canvas, `+x` runs toward the upper right and `+y` runs toward the upper left. Keep components roughly 3 tiles apart so labels, pills, and icons do not collide.
4. **Group membership lives on nodes:** In `build_diagram`, `groups` is strict (`{id, name, color?}`). Assign each node to a region via `node.group = "<group_id>"`, never by listing nodes inside `groups[]`.
5. **Revisions and checkpoints:** Every change records a revision (newest 100 kept, plus original and named checkpoints). Call `save_checkpoint` before risky layout refactors; use `restore_revision` to undo mistakes.
6. **Never trust a layout without viewing the PNG:** Render every view to PNG and inspect the image at reader scale before declaring the diagram done.

## Workflow: MCP mode (live server or stdio)

Run Isodia locally or connect to an MCP endpoint:

- Stdio MCP: `bun /path/to/isodia-mcp/src/server/mcp-stdio.ts` (set `ISODIA_URL` to the editor origin, for example `http://localhost:4401`, and `ISODIA_DB` if using a custom SQLite path).
- HTTP MCP: `http://localhost:4400/mcp` (dev API via `bun run dev:api`; include `Authorization: Bearer <ISODIA_TOKEN>` on hosted instances).

Standard MCP sequence:

1. `list_projects` or `create_project({name, description?})` to get a project ID (or `import_project` from an existing Isoflow JSON).
2. `search_icons({query})` for each component noun you are unsure about.
3. `build_diagram({project, view?, nodes, edges, groups})` to replace a view with an automatically laid-out graph (edges flow upper-left to lower-right; each group becomes a titled colored region). Re-running `build_diagram` with the same `node.id` updates the existing item in place.
4. `edit_diagram({project, view?, operations})` for targeted atomic edits (`move_item`, `move_region`, `update_item`, `connect`, `update_connector`, `add_region`, `update_region`, `add_text`, `auto_layout`, etc.). If any operation fails, nothing is saved.
5. `render_diagram({project, view?, format: "png"})` (defaults to the view's canvas width clamped to 1600–3200 px; override with `width` 200–4800 if needed) and visually inspect the returned PNG.
6. If any text sits behind an icon, overlaps a connector pill, or touches a region border, move the offending component or region with `edit_diagram` (`move_item` / `move_region`), re-render, and re-inspect. Repeat until clean.
7. Export or share:
   - Static image for docs or tickets: PNG from `render_diagram`.
   - Portable editable file: `export_project({project, standalone: true})` (embeds referenced bundled icons; omit `standalone` for smaller Isodia-native JSON).
   - Live read-only link: `share_project({project, action: "create", view?})`. Remember: `view` only picks the opening tab; anyone with the link can read ALL views and notes in the project. Review the whole project before sharing, and revoke with `action: "revoke"` when access should end.

## Workflow: Headless file mode (no running server)

When authoring repo-checked-in Isoflow JSON directly (for example before running `isodia-walkthrough`), import `isodia-mcp`'s own parser, layout, and PNG renderer via Bun from your checkout:

1. Validate model JSON with `parseModel` from `src/core/schema.ts`.
2. Optionally construct views programmatically with `buildDiagram` / `applyOperations` from `src/core/model.ts`.
3. Render each view to PNG with `renderViewSvg` + `resolvePngWidth` (`src/core/render.ts`) and `svgToPng` (`src/core/png.ts`), and visually inspect every PNG before committing.

## Visual inspection checklist (required before delivery)

Check every rendered PNG at full readable size:

- [ ] No component label overlaps another label, icon, or region title.
- [ ] No connector pill clips into a node icon or adjacent pill.
- [ ] Region borders wrap their contained nodes with clear breathing room.
- [ ] No orthogonal connector routes needlessly back through an unrelated icon.
- [ ] Component names, notes, and labels contain no secrets, local paths, or unintended internal details.

## Reference files

- `references/icons-and-ops.md`: All 69 bundled icon IDs, palette names, connector styles, `diagramSpecSchema`, and all 16 `edit_diagram` operation shapes.
