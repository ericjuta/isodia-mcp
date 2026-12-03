# Isodia Icons, Palette, and Operations Reference

Derived from `src/server/mcp.ts`, `src/core/operations.ts`, `src/core/types.ts`, and `src/core/iconset/icons.ts`.

## Palette and connector styles

- Named palette colors: `blue`, `purple`, `yellow`, `red`, `orange`, `green`, `teal`, `slate` (or any hex `#rrggbb`).
- Defaults: regions default to `blue`; connectors default to `slate`.
- `CONNECTOR_STYLES`: `SOLID`, `DOTTED`, `DASHED`.

## MCP tools (`src/server/mcp.ts`)

1. `list_projects`: list projects with IDs, names, revisions, and editor URLs.
2. `create_project`: `{name, description?}` -> creates project with initial `Overview` view.
3. `delete_project`: `{project}` -> permanently deletes project, revisions, and shares.
4. `get_diagram`: `{project, view?}` -> structured view items, connectors, regions, text, view list, revision.
5. `search_icons`: `{query, limit?}` -> search bundled isometric icons (empty query lists all; product synonyms like `postgres`, `kafka`, `s3`, `lambda` resolve to generic nouns).
6. `build_diagram`: `{project, view?, nodes, edges?, groups?}` -> replace view with auto-laid-out graph.
7. `edit_diagram`: `{project, view?, operations}` -> atomic batch of edits.
8. `render_diagram`: `{project, view?, format?: "png" | "svg", width?: 200..4800}` -> defaults to PNG sized to the view width clamped to 1600–3200px (bounded by a 12 MP pixel ceiling).
9. `manage_views`: `{project, action: "create" | "update" | "delete", view?, name?, description?, copyFrom?}`.
10. `list_revisions`: `{project}` -> newest first.
11. `restore_revision`: `{project, revision}` -> restores earlier revision as a new revision.
12. `save_checkpoint`: `{project, label}` -> names current revision so it survives 100-revision pruning.
13. `share_project`: `{project, action: "create" | "list" | "revoke", view?, token?}`.
14. `export_project`: `{project, standalone?: boolean}` -> Isoflow JSON (`standalone: true` embeds referenced icons).
15. `import_project`: `{name?, model}` -> create project from Isoflow JSON.

## `build_diagram` schema (`diagramSpecSchema`)

- `nodes` (min 1): `{id, name, icon?, description?, group?}`
  - `id`: `/^[A-Za-z0-9][A-Za-z0-9_-]*$/`
  - `group`: ID of a group in `groups[]` (membership is set here, never on `groups[]`).
- `edges` (default `[]`): `{from, to, label?, color?, style?}`
- `groups` (default `[]`, strict object): `{id, name, color?}`

## `edit_diagram` operations (`operationSchema`)

Every batch is atomic. `itemRef` accepts an item ID or an unambiguous exact item name in the view.

- `add_item`: `{op: "add_item", name, icon?, description?, tile?: {x, y}, id?}`
- `place_item`: `{op: "place_item", item, tile?: {x, y}}` (place an existing project item into this view)
- `update_item`: `{op: "update_item", item, name?, icon?, description?}` (empty string clears `description`)
- `move_item`: `{op: "move_item", item, tile: {x, y}}`
- `remove_item`: `{op: "remove_item", item, everywhere?: boolean}`
- `connect`: `{op: "connect", from, to, label?, color?, style?, width?, via?: [{x, y}]}`
- `update_connector`: `{op: "update_connector", connector, label?, color?, style?, width?}`
- `remove_connector`: `{op: "remove_connector", connector}`
- `add_region`: `{op: "add_region", items?: [itemRef...], from?: {x, y}, to?: {x, y}, label?, color?}`
- `update_region`: `{op: "update_region", region, from?, to?, color?, label?}`
- `move_region`: `{op: "move_region", region, by: {x, y}}` (moves region plus everything inside it)
- `remove_region`: `{op: "remove_region", region}`
- `add_text`: `{op: "add_text", content, tile: {x, y}, fontSize?, orientation?: "X" | "Y"}`
- `update_text`: `{op: "update_text", text, content?, tile?, fontSize?, orientation?}`
- `remove_text`: `{op: "remove_text", text}`
- `auto_layout`: `{op: "auto_layout"}`

## All 69 bundled isometric icon IDs (`src/core/iconset/icons.ts`)

Compute and services:
`server`, `vm`, `container`, `cluster`, `service`, `worker`, `function-module`, `cronjob`, `api`, `gateway`, `agent`, `model`

Storage, data, and streaming:
`database`, `storage`, `bucket`, `cache`, `table`, `queue`, `stream`, `search`, `log`, `folder`, `document`

Networking and edge:
`cloud`, `globe`, `cdn`, `dns`, `loadbalancer`, `router`, `switch-module`, `tower`, `webhook`

Security and identity:
`firewall`, `shield`, `lock`, `key`, `vault`

Clients, people, and org:
`user`, `users`, `browser`, `desktop`, `laptop`, `mobiledevice`, `office`, `speech`, `mail`, `mailmultiple`, `bell`

Dev, ops, and observability:
`code`, `repo`, `pipeline`, `package-module`, `chart`, `gear`, `printer`

Finance, commerce, and physical:
`wallet`, `bank`, `chain`, `paymentcard`, `cardterminal`, `truck`, `truck-2`, `plane`

Generic and media:
`block`, `cube`, `sphere`, `pyramid`, `diamond`, `image`
