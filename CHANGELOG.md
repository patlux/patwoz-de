# Changelog

Versions are `YYYY.MM.DD-N`: release date and build number of that day.
Entries come from the changesets in `.changeset/` (`bun run changeset`, `bun run release`).

## 2026.11.25-1

### Added

- Every deployment carries a calendar version (YYYY.MM.DD-N): bun run deploy only ships a released, committed tree, labels the Cloudflare deployment with the version and commit, and https://patwoz.dev/version.json reports both.
- On phones the glass lens of the bottom tab bar can be dragged to another tab with native momentum and snapping; letting go opens that tab.

### Changed

- The navigation no longer runs scripts while the page scrolls: on desktop the tab bar docks below the top edge and hands over to a compact capsule with a short cross-fade, and hovering the capsule brings back the full bar.

### Fixed

- The bottom tab bar no longer sticks to the end of the home page after the intro in Safari.
- Page changes glide only the lens to the new tab instead of flying its label across the bar, labels keep their place from page to page, and the hover highlight appears on the hovered tab instead of sliding in from the last one.
- Header controls no longer keep a hover state or flash grey after a tap on touch screens.
