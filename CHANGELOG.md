# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased] 0.2.0 candidate

### Added

- Firefox desktop packaging and Safari development hosts for Mac, iPhone and
  iPad. Signing, live validation and store availability are tracked in
  [#36](https://github.com/yasingedik/cleanedin/issues/36).
- Debug mode lists the matching filters under **Why hidden?** on each hidden badge.
- Feed status and an optional local diagnostic download with counts and timings.
- Compact touch controls and a shared settings view for the toolbar and feed.

### Changed

- Use a packaged content script and a shared filtering core. Each browser uses
  its own background and storage adapter configuration.
- Reuse post facts for settings changes and process feed updates in batches.
- Keep schema 6, existing filter defaults and legacy imports. Move panel position
  from LinkedIn page storage into local extension storage. Safari stays local.

### Fixed

- Keep save feedback readable, improve keyboard focus, and sharpen control contrast.
- Avoid interpreting ordinary download and comment controls as ad markers.
- Refresh filtering after navigation, tab resume, post reuse and feed replacement.
- Keep unrelated settings edits from overwriting each other and report save failures.
- Avoid hiding unfamiliar cards on weak signals alone. Reset temporary reveals
  when the route or underlying post changes.

## Earlier development notes

### Added

- Initial MV3 extension scaffold
- Feed observation, extraction, classifier, decision, and rendering pipeline
- Popup settings UI with local/sync storage support
- Unit and fixture tests
- Extension-loaded Playwright E2E harness with deterministic local fixtures
- Donation support section in popup with configurable providers
- GitHub funding metadata (`.github/FUNDING.yml`)

### Changed

- Migrated linting to ESLint flat config
- Moved manifest copying into Vite build plugin for build/watch determinism
- Updated CI to run deterministic install, build, and Chromium Playwright e2e lane

### Fixed

- Feed observer now attaches when root mounts late and reattaches after root detach
- Removed fragile text-only ad/engagement classification fallbacks (precision-first)
- Reduced image false positives from zero-dimension/weak image signals
- Improved age parsing for ISO timestamps and aggregated relative time tokens
- Isolated temporary reveal/badge rendering to root-scoped state
