# patwoz.dev — project instructions

- Read [CONTRIBUTING.md](CONTRIBUTING.md) before committing, releasing or
  deploying.
- Every commit adds a changeset with a `type` (`added`, `changed`, `fixed`,
  `removed`) and a summary for the changelog. Tests, docs, formatting and
  tooling add an explicit **empty** changeset. Stage it in the same commit;
  never bypass the lefthook pre-commit hook.
- Versions are calendar versions `YYYY.MM.DD-N` in `VERSION`, not semver.
  Cut them only on a clean `main`: run `bun run release`, review the diff,
  run `bun run validate`, then commit as `release <version>`.
- Deploy only a released tree: `bun run deploy` runs `bun run release:check`
  first and refuses dirty trees, pending release notes and a missing changelog
  section. Deployments, pushes and tags need an explicit request.
- Checks: `bun run validate`; `bun run changeset:test` after changing
  `scripts/changeset.py`. Browser E2E (`bun run test:e2e`) runs on a GUI test
  host, not on the development Mac.
