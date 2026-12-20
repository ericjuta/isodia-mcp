---
name: isodia-walkthrough
description: Author, validate, render preview cards for, checksum, and prepare published interactive Isodia walkthroughs using isodia-mcp. Use when adding an architecture walkthrough to a repository or preparing a versioned public walkthrough snapshot for an article, README, or Cloudflare Worker embed.
---

# Isodia Walkthrough Skill

Use this skill to turn an Isoflow architecture model into a versioned, public-safe interactive walkthrough snapshot with verified Open Graph / preview cards and SHA-256 checksums using `isodia-mcp`.

Requires [Bun](https://bun.com/docs/installation) and [Node.js](https://nodejs.org/en/download) 22.12+ (22.23+, 24.22+ or 26.12+ for the Cloudflare `cf` CLI) with dependencies installed (`bun install --frozen-lockfile` in your `isodia-mcp` checkout).

## Conceptual model

- **Model (`<slug>.isoflow.json`):** Source Isoflow JSON containing shared `items` (components with lasting technical notes) and focused `views`.
- **Manifest (`<slug>.walkthrough.json`):** Author file (`schemaVersion: 1`) naming the walkthrough `title`, canonical `articleUrl`, ordered published `views[]`, and 1 to 30 ordered `steps[]` (`id`, `title`, `body`, `view`, optional `component`).
- **Publication (`<slug>-v1.json`, conventionally versioned):** Immutable prepared snapshot written by `scripts/prepare-walkthrough.ts`; the CLI refuses to overwrite an existing file and the name must be a lowercase slug. Trims unreferenced views/items/icons/colors/timestamps, embeds referenced bundled icons, and enforces a 5 MiB size limit.
- **Cards (`cards/<step-id>.png`):** 1200x630 PNG preview cards rendered per step by `scripts/render-walkthrough-cards.ts`.
- **Checksums (`SHA256SUMS`):** Pinned `sha256sum` of the reviewed publication file.

A publication is NOT a live project and NOT a share link. Later edits to a project never alter a published snapshot.

## Step-by-step workflow

### 1. Design focused views and export the model

- Give each step a view that shows what that step explains and little else (usually 3 to 6 steps per repo or article; one idea per step).
- Use bundled generic `isodia` icons only (see `isodia-diagram` skill); put product, crate, or service names in `item.name`.
- Put lasting component facts in `item.description` (notes visible in every view). Keep step `body` prose short (2 to 4 plain-text sentences) and explicitly name any focused `component` in the prose so the step makes sense without relying on outline color alone.

### 2. Write the manifest (`<slug>.walkthrough.json`)

```json
{
  "schemaVersion": 1,
  "title": "System architecture walkthrough",
  "articleUrl": "https://github.com/owner/repo#architecture-walkthrough",
  "views": ["overview", "request-path"],
  "steps": [
    {
      "id": "overview",
      "title": "High-level component boundaries",
      "body": "Inbound traffic enters through the gateway before reaching the core store.",
      "view": "overview",
      "component": "gateway"
    }
  ]
}
```

Hard schema constraints (`src/core/walkthrough.ts`):

- Publication filename (without `.json`) and every `steps[].id` must match `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` (lowercase letters, digits, single hyphens; max 100 chars).
- `schemaVersion` must be `1`; `steps` must contain 1 to 30 unique step IDs.
- `articleUrl` must be `https://` (or loopback `http://localhost` / `http://127.0.0.1` for local preview only), max 2000 chars, no credentials. Only this URL's exact origin may frame `/embed`.
- Every `steps[].view` must appear in `views[]` (no duplicates in `views[]`), and every optional `steps[].component` must exist inside that step's view.
- `title` and `steps[].title` are at most 100 chars; `steps[].body` is at most 4000 chars.

### 3. Prepare the publication snapshot

From your `isodia-mcp` checkout (or pointing at its scripts path):

```sh
bun scripts/prepare-walkthrough.ts \
  /path/to/docs/walkthrough/<slug>.isoflow.json \
  /path/to/docs/walkthrough/<slug>.walkthrough.json \
  /path/to/docs/walkthrough/<slug>-v1.json
```

Note: `prepare-walkthrough.ts` opens output with `wx` and refuses to overwrite an existing file. While iterating before first publication, remove the draft file first; after a version is published live, NEVER edit it in place (create `-v2.json` instead and never rename published step IDs).

### 4. Review the ENTIRE prepared JSON (mandatory privacy gate)

Preparation trims unlisted views, but it is NOT a redactor. Every item name, note, connector label, region title, text box, and custom icon in any included view is public. Inspect the prepared JSON directly before committing or publishing:

```sh
out=docs/walkthrough/<slug>-v1.json
jq -r '.title, .articleUrl' "$out"
jq -r '.steps[] | "\(.id): \(.title)\n  \(.body)"' "$out"
jq -r '.model.items[] | "\(.name): \(.description // "")"' "$out"
jq -r '.model.views[] | .name, (.connectors[]?.description // empty), (.textBoxes[]?.content // empty)' "$out"
jq -r '.model.icons[]?.id' "$out"
```

Verify zero secrets, zero local filesystem paths (`/home/`, `/Users/`), zero internal hostnames, and zero unredacted private notes.

### 5. Render preview cards and visually inspect every PNG

```sh
bun scripts/render-walkthrough-cards.ts \
  /path/to/docs/walkthrough/<slug>-v1.json \
  /path/to/docs/walkthrough/cards
```

Open and visually inspect EVERY generated PNG in `docs/walkthrough/cards/`. Check for overlapping labels, clipped connector pills, tight region edges, or tangled routes. If ANY defect appears:

1. Fix tile coordinates/spacing in `<slug>.isoflow.json`.
2. Re-run `prepare-walkthrough.ts` (for an unpublished draft) and `render-walkthrough-cards.ts`.
3. Re-inspect the updated PNG until every card is clean.

### 6. Pin checksums and wire README / preview

```sh
(cd docs/walkthrough && sha256sum <slug>-v1.json > SHA256SUMS && sha256sum -c SHA256SUMS)
```

Document the local preview command in the repo README:

```sh
ISODIA_WALKTHROUGHS_DIR=/path/to/docs/walkthrough bun run dev:api
# With bun run dev:web running, open:
# http://localhost:4401/w/<slug>-v1?step=<first-step-id>
```

## Revising and withdrawing

- Never overwrite an already-published version (`v1` -> `v2`).
- Never rename an existing step ID (breaks article `?step=` deep links).
- Never reuse a withdrawn publication filename for different content.

## Reference files

- `references/publication-checklist.md`: Full publication checklist, local/production/Cloudflare serving notes, iframe embed template, CSP `frame-ancestors` rules, and WebMCP reader tools (`list_steps`, `read_step`, `go_to_step`).
