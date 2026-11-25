# Contributing

How changes get onto patwoz.dev: commits, changesets, versions and deploys.
Setup and commands are in [README.md](README.md).

## Commits

- Short English messages in present tense, like the existing history
  (`keep the tab bar floating after the intro`).
- Small, independently reviewable slices; stage explicit paths.
- The pre-commit hooks run through [lefthook](lefthook.yml): ESLint, Prettier
  and the changeset check. Install them once per clone with
  `bun x lefthook install`. Never bypass them (`--no-verify`); fix the finding.
- Every commit adds a changeset (next section).

## Changesets

A changeset is a small Markdown file in `.changeset/` that says what a commit
changed, written for whoever reads the changelog. The pre-commit hook rejects
every commit that does not add one. Exempt are merge commits (their changesets
come from the merged branches) and release commits (they change `VERSION` and
`CHANGELOG.md`). `git commit --amend` passes when the amended commit as a whole
adds a changeset.

```sh
bun run changeset          # interactive: type and summary
python3 scripts/changeset.py add --type fixed "The tab bar floats again after the intro."
python3 scripts/changeset.py add --empty   # deliberately no changelog entry
git add .changeset/<new file>              # stage it with the change
bun run changeset:status   # pending changesets and the next version
```

The file looks like this:

```markdown
---
type: fixed
---

The tab bar floats again after the intro.
```

| Type      | Use for                                         |
| --------- | ----------------------------------------------- |
| `added`   | New pages, features and capabilities            |
| `changed` | Changes to existing behavior, design or content |
| `fixed`   | Bug fixes                                       |
| `removed` | Removed pages or features                       |

Use `--empty` (frontmatter `---` twice, no body) when a commit has nothing for
the changelog: tests, documentation, formatting, tooling or a refactor without a
visible effect. It still has to be added: skipping the entry is a decision, not
an omission.

Each summary becomes one bullet in its section; multiple lines stay in the same
bullet. Describe the effect for visitors, not the implementation, and do not
paste the commit message.

## Versions

Versions are calendar versions `YYYY.MM.DD-N`: the local date of the release and
a build number that starts at 1 and increments with every further release on the
same day (`2026.11.25-1`, `2026.11.25-2`, then `2026.11.26-1`). They are not
semver, so `scripts/changeset.py` implements the
[changesets](https://github.com/changesets/changesets) workflow itself.

Cut a version on a clean `main` after a completed and verified slice:

```sh
bun run changeset:status   # validate pending notes, preview the version
bun run release            # main only: VERSION, CHANGELOG.md, consumes .changeset/
git diff                   # review the new changelog section
bun run validate
git add -A .changeset CHANGELOG.md VERSION
git commit -m "release 2026.11.25-1"
```

`bun run release` turns all pending changesets into a new section at the top of
[CHANGELOG.md](CHANGELOG.md), writes the version to `VERSION` and deletes the
changesets it consumed, empty ones included. It needs at least one changeset with
notes and never commits, tags or pushes.

Branches never cut versions: two branches would take the same build number.
They keep their changesets, which are released after the merge.

## Deploy

Only released trees are deployed:

```sh
bun run deploy
```

The deploy first runs `bun run release:check`. It refuses

- a branch other than `main`,
- a working tree with changes or untracked files,
- pending changesets with release notes (empty ones are allowed: tests, docs,
  tooling),
- a missing `VERSION` or a `CHANGELOG.md` without a section for it.

The Cloudflare Pages deployment carries the commit hash and the message
`patwoz.dev <version>`, and the site reports both at
[`/version.json`](https://patwoz.dev/version.json):

```sh
curl https://patwoz.dev/version.json
```

## Checks

```sh
bun run validate           # format, lint, types, contact worker, build, tests, changesets
bun run changeset:test     # after changing scripts/changeset.py
```
