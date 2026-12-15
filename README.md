# CleanedIn

CleanedIn is a Manifest V3 extension that filters LinkedIn feed noise with compact, rule-based controls.

## What It Does

- Category filters with per-category `Show/Hide` switches:
  - ads/promoted, suggested, recommended-for-you
  - reactions (`liked`, `loved`, `supported`, `celebrated`, `funny`, `insightful`)
  - commented, followed/following, reposted/shared
  - media (`video`, `poll`, `image`, `link`, `carousel`)
- Identity filters:
  - connection levels (`following`, `1st`, `2nd`, `3rd+`)
  - profile types (`individual`, `group`, `company`, `other`)
  - explicit hidden-name list
- Value filters with `Off/Hide` controls:
  - include keywords
  - exclude keywords
  - age limit in days
- Hidden badges with context:
  - matched keyword/name
  - matched connection/profile type
  - category + actor context for reaction/repost-style posts
- Popup sections are collapsible, compact, and remember open/closed state.

## Troubleshooting the feed

On a narrow screen, select **Open** to expand CleanedIn Options and **Close**
to return to the feed. On desktop, drag the header or focus it and use the
arrow keys to move the panel. Use the bottom corner or focus the resize
control and press the arrow keys to change its size. Select **Dock** to
return to the sidebar when available. Compact mode keeps your desktop layout.

Open the CleanedIn Options panel on LinkedIn. **Feed detected** means CleanedIn
recognizes the posts, even if none match your filters. If the panel reports
limited filtering or no posts, use **Download report** to save
`cleanedin-diagnostics.json` for a bug report. If you hid the panel, enable
it in the toolbar popup first.

The [diagnostic report](docs/architecture.md#feed-diagnostics) contains only
status, counts and timing for this feed session. Nothing is sent automatically.
The separate settings export includes your private lists and is for backups.

## Scope

- Browsers: Chrome + Edge (MV3)
- Target surface: LinkedIn feed routes only
- Not affiliated with LinkedIn Corporation

## Local Setup

### Prerequisites

- Node.js `>=24` (Node 24 LTS used in CI)
- npm

### Install

```bash
npm ci
```

### Build

```bash
npm run build
```

### Load Unpacked

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable Developer Mode.
3. Click **Load unpacked**.
4. Select `dist/`.

Detailed guide: `docs/local-browser-testing.md`.

## Quality Checks

```bash
npm run lint
npm run typecheck
npm run typecheck:core
npm run test
npm run test:fixtures
npm run build
npm run test:e2e
```

## Store Packages (Chrome + Edge)

- Workflow: `.github/workflows/store-packages.yml`
- Trigger:
  - manual (`workflow_dispatch`)
  - or push a version tag (`v*`)
- Output artifacts:
  - `cleanedin-chrome-vX.Y.Z.zip`
  - `cleanedin-edge-vX.Y.Z.zip`
- `publish-chrome` and `publish-edge` consume these artifacts (no rebuild in publish workflows).
- Manual publish runs require the upstream `store-packages` run ID as `store_run_id`.

Release steps are documented in `docs/release-checklist.md`.

## Website + Legal Pages

- Landing page: `docs/cleanedin/index.html`
- Privacy policy: `docs/cleanedin/privacy-policy.html`
- Terms of service: `docs/cleanedin/terms-of-service.html`
- Target hosted URLs:
  - `https://cleanedin.yasingedik.com/`
  - `https://cleanedin.yasingedik.com/privacy-policy.html`
  - `https://cleanedin.yasingedik.com/terms-of-service.html`
- Legacy privacy page kept for compatibility: `docs/privacy-policy.html`

## Firebase Hosting

- Hosting config: `firebase.json`
- Project alias template: `.firebaserc.example`
- Deployment guide: `docs/firebase-hosting.md`
- Auto-deploy workflow: `.github/workflows/deploy-firebase-hosting.yml`
- Required GitHub secrets:
  - `FIREBASE_PROJECT_ID`
  - `FIREBASE_SERVICE_ACCOUNT`
- Recommended Firebase project setup: dedicated project/site for `cleanedin.yasingedik.com`

## Repository Layout

- `entrypoints/`: WXT content script, service worker and popup document
- `wxt.config.ts` and `manifest.json`: MV3 build settings and shared extension metadata
- `src/application/`: tab navigation, route lifecycle, scheduling, tracking and diagnostics
- `src/content/`: feed session, extraction orchestration and panel wiring
- `src/ui/`: shared settings controls, panel layout, post visibility, badges, reveals and feed status
- `src/sites/linkedin/`: feed discovery, scoped DOM observations, post identity and panel placement
- `src/core/`: generic text, time and decision helpers
- `src/features/linkedin/`: metadata, category rules, evidence, filter predicates and typed reasons
- `src/popup/`: toolbar startup and embedded sizing
- `src/platform/`: extension API contracts and WXT implementation
- `src/settings/`: schema, migrations, import/export, serialized updates, storage and panel preferences
- `src/shared/`: shared types and compatibility exports
- `tests/`: unit, fixtures, e2e, and security tests
- `docs/`: operational documentation

## Modular Extension Development

For AI-assisted contributions, read [AGENTS.md](AGENTS.md) and the
[AI development harness](docs/ai/README.md). Run `npm run ai:check` for the shared
local validation loop; CI uses the full profile and saves a JSON evidence report.

The next cross-browser version is developed on `develop/modular-extension`.
Issue PRs target that branch; one final integration PR will target `main` after
implementation and candidate validation. See the [architecture](docs/architecture.md)
and [release scope and workflow](docs/modular-release.md) for the design, preserved
behavior, browser targets, and ordered issues. The [Firefox desktop candidate](docs/local-browser-testing.md#firefox-desktop-mv3-candidate)
has a separate build and installed test. The [Safari macOS development build](distribution/safari/README.md) requires Xcode. The [iPhone and iPad build](distribution/safari/mobile.md) uses the same Safari extension. These targets are not in the current release.

## Roadmap

See `ROADMAP.md` (includes mobile companion app exploration).

## Contributing and Support

- Contributing: `CONTRIBUTING.md`
- Security: `SECURITY.md`
- Support: `SUPPORT.md`
- Code of Conduct: `CODE_OF_CONDUCT.md`

## License

GPL-3.0-or-later. See `LICENSE`.
