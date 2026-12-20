# skills - agent skills for isodia

One job: keep the two installable agent skills accurate against the code they drive.

## Inputs

- Working (this change): the skill or reference you are editing
- Reference (every run): `../src/server/mcp.ts` (MCP tool names and schemas)
- Reference (every run): `../src/core/operations.ts` (edit operations)
- Reference (every run): `../src/core/iconset/icons.ts` (bundled icon IDs)
- Reference (every run): `../src/core/walkthrough.ts` (walkthrough schema limits)
- Reference (every run): `../docs/walkthroughs.md` (publication guide)
- Reference (every run): `../scripts/install-skills.sh` (installer)
Do NOT load: `../docs/engineering/` and the whole `../src/` tree.

## Process

1. Edit `SKILL.md` or `references/*.md`; keep each skill self-contained because `install-skills.sh` copies it out of the repo.
2. When a fact comes from code or a guide, state it and let the checks verify it.
3. Do not add files to a skill folder that are not part of the skill.

## Outputs

- `isodia-diagram/SKILL.md`, `isodia-diagram/references/icons-and-ops.md` -> `skills/`
- `isodia-walkthrough/SKILL.md`, `isodia-walkthrough/references/publication-checklist.md` -> `skills/`

## Check

Run `bun test test/skills.test.ts` and `bun scripts/check-docs.ts` from the repository root. `test/skills.test.ts` checks frontmatter, references, tool/operation/icon lists and quoted counts; `check-docs.ts` checks the restated schema limits and palette against code.
