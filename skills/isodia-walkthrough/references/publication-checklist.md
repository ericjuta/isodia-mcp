# Isodia Walkthrough Publication Checklist and Embed Reference

Derived from `docs/walkthroughs.md` and `src/core/walkthrough.ts`.

## Pre-publish checklist

- [ ] Public-safe model exported and manifest written with `schemaVersion: 1` and a versioned slug (for example `<slug>-v1`).
- [ ] Prepared JSON inspected in full (all titles, `articleUrl`, step prose, item names/notes, connector labels, region titles, text boxes, custom icons).
- [ ] `articleUrl` set to the real canonical HTTPS article or repo URL (use a separate preview publication for staging or loopback testing).
- [ ] Every card rendered via `scripts/render-walkthrough-cards.ts` and visually inspected at readable size with zero label collisions or clipping.
- [ ] `SHA256SUMS` generated and verified with `sha256sum -c SHA256SUMS`.
- [ ] Full-page step link tested in a private window without `ISODIA_TOKEN` when serving live.
- [ ] If embedded, iframe tested from the real article origin at both desktop and narrow mobile width, with descriptive `title` and a plain fallback link beside it.

## Serving modes

- **Dev preview (no build needed):**
  `ISODIA_WALKTHROUGHS_DIR=/path/to/dir bun run dev:api` plus `bun run dev:web`, then open `http://localhost:4401/w/<pub-id>?step=<step-id>`.
- **Single-origin built server:**
  `bun run build && ISODIA_WALKTHROUGHS_DIR=/path/to/dir bun start`, then open `http://localhost:4400/w/<pub-id>`.
- **Production container:**
  Mount publications read-only (`-v /srv/isodia/walkthroughs:/walkthroughs:ro`), set `ISODIA_WALKTHROUGHS_DIR=/walkthroughs`, `ISODIA_TOKEN`, and reachable `ISODIA_URL`. Stage atomically via `mktemp` + `install -m 0444` + `ln` (refuses overwrite). Publications are public and served with `Cache-Control: no-store`.
- **Cloudflare Worker:**
  Reads `ISODIA_WALKTHROUGHS_DIR` at build time and validates every file (invalid files fail the build). See `deploy/askgina-os-walkthrough/` in `ericjuta/isodia-mcp` for the reference reader Worker layout with `publications/SHA256SUMS` and `public/og/`.

## Public URLs and embed snippet

For `ISODIA_URL=https://diagrams.example.com`:

- Full page (refuses framing): `https://diagrams.example.com/w/<pub-id>?step=<step-id>`
- Compact embed: `https://diagrams.example.com/w/<pub-id>/embed?step=<step-id>`
- Raw snapshot JSON: `https://diagrams.example.com/api/walkthroughs/<pub-id>`

Embed template:

```html
<figure>
  <iframe
    src="https://diagrams.example.com/w/<pub-id>/embed?step=<step-id>"
    title="<Walkthrough title>, step: <Step title>"
    width="100%" height="560" loading="lazy"
    style="border: 1px solid #d8d4ca; border-radius: 8px"></iframe>
  <figcaption>
    <a href="https://diagrams.example.com/w/<pub-id>?step=<step-id>">Open the
    walkthrough at "<Step title>"</a> if the diagram does not load.
  </figcaption>
</figure>
```

Embed CSP rules:

- `/embed` sends `Content-Security-Policy: frame-ancestors <origin>` matching `articleUrl`'s exact scheme, host, and port.
- Reverse proxies must preserve `frame-ancestors` and must NOT inject a conflicting `X-Frame-Options` header on `/embed`.
- `http://localhost:<port>` and `http://127.0.0.1:<port>` are distinct browser origins; match the exact host and port in preview manifests.

## WebMCP read-only tools exposed by the reader page

When the browser supports WebMCP, the walkthrough reader exposes three read-only tools:

- `list_steps`: returns walkthrough title, `articleUrl`, current step ID, and ordered step entries (`id`, 1-based position, `title`, `view`, absolute link).
- `read_step({stepId?})`: returns prose, view, component names, and focused component notes for `stepId` (or current step).
- `go_to_step({stepId})`: navigates reader to `stepId` and returns the same details as `read_step`.
