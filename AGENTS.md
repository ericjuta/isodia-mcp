# isodia-mcp

Isometric architecture diagrams that agents and people draw together: an MCP server, a browser canvas, revision history and share links over one model.

## Where things live

| Path | What it is |
| --- | --- |
| `README.md` | Human entry: quick start, MCP setup, configuration |
| `docs/` | Product guides for users and operators, contract [docs/CONTEXT.md](docs/CONTEXT.md) |
| `docs/engineering/` | Dated engineering records, contract [docs/engineering/CONTEXT.md](docs/engineering/CONTEXT.md) |
| `skills/` | Installable agent skills, contract [skills/CONTEXT.md](skills/CONTEXT.md) |
| `DESIGN.md` | Design authority: tokens, drawing rules, reasons, debts |
| `src/` | Core model, layout, renderer, server, MCP and Workers |
| `web/` | Browser canvas and reader app |
| `scripts/` | Checks, demos and build-time helpers |
| `test/` | Bun tests |
| `deploy/` | Reader-only Worker for the Ask Gina OS walkthrough |
| `CONTEXT.md` | Workspace map and layer routing |

## Route by task

| If | Go to | Then stop at |
| --- | --- | --- |
| Read or change a product guide | [docs/CONTEXT.md](docs/CONTEXT.md) | its `## Check` |
| Write or update an engineering record | [docs/engineering/CONTEXT.md](docs/engineering/CONTEXT.md) | its `## Check` |
| Edit an agent skill | [skills/CONTEXT.md](skills/CONTEXT.md) | its `## Check` |
| Check the design rules | [DESIGN.md](DESIGN.md) | — |
| Change code | [README.md](README.md), then `src/` | the narrow test for the change |
| Publish a walkthrough | [docs/walkthroughs.md](docs/walkthroughs.md) | its publication checklist |

## The one rule

One home per fact: code owns code facts. Docs and skills state a code fact only where a reader needs it, and `bun scripts/check-docs.ts` fails when a quoted fact drifts. Regenerate generated indexes with `bun scripts/docs-index.ts`; never edit them by hand.

If your agent reads another entry name, point it here; never copy this file.
