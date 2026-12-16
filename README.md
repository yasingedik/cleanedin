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

## Browser availability

**0.2.0 is a release candidate.** The existing listings are
[Chrome](https://chromewebstore.google.com/detail/cleanedin-feed-filter/bkehbcmkfalhkfofndlcnpnjdefdgjjp)
and [Edge](https://microsoftedge.microsoft.com/addons/detail/cleanedin-feed-filter/ghahgjdkejpbbdomfmbbikcdejlpnomf).
A listing link does not mean this version is available. See the
[release record](https://github.com/yasingedik/cleanedin/issues/36) for results.

| Browser | Minimum targeted | How to try the candidate |
| --- | --- | --- |
| Chrome and Edge desktop | 128 | [Load unpacked](#load-unpacked) in a separate test profile |
| Firefox desktop | 128 | [Temporary add-on](docs/local-browser-testing.md#firefox-desktop-mv3-candidate), removed on exit |
| Safari on Mac | Safari 18, macOS 15 | [Xcode development build](distribution/safari/README.md) |
| Safari on iPhone and iPad | iOS or iPadOS 18 | [Simulator or signed development build](distribution/safari/mobile.md) |

Minimum versions and live behavior still need [verification](docs/release-checklist.md#required-matrix).
Mobile Chrome, mobile Firefox and the native LinkedIn app are outside this release.
CleanedIn is independent of LinkedIn Corporation.

## Site access, settings and backups

Allow access to `https://www.linkedin.com/*` and reload the tab. The content
script runs across that origin so it can follow navigation into the home feed.
Only the home feed (`/`, `/feed`, `/feed/`) gets filtering and the panel.
Filtering reads rendered posts on your device. It does not block requests,
edit your account or send your feed to CleanedIn.

The extension uses the **storage** permission. Category actions, the main switch,
badges and panel visibility can sync through your browser when available.
Safari uses local storage only. Keywords, names, relationship and profile rules,
age limits and panel position stay local. There is no CleanedIn account or
sync between browser vendors. If saving fails, keep the popup open and retry.

Before an upgrade, open **Data → Export** and keep the JSON file private.
Use **Data → Import** to restore it; try the toolbar popup if the panel cannot
open a file picker. The backup contains your filter lists but not panel position
or open sections. Import updates supplied rules and leaves omitted fields alone.
Use the same store listing to update without uninstalling. An unpacked copy is
a separate installation and does not inherit your store preferences.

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
npm run ai:check
# With Chromium installed and the previous release in Git history:
npm run ai:check -- --full
```

## Browser candidates

Run `npm run ai:check` to prepare versioned Chrome, Edge, Firefox and
Safari web ZIPs under `.output/candidate/`. CI adds validation reports
and Apple development hosts. Version tags run the same gates. Chrome and
Edge publication requires manual dispatch with the reviewed tag run ID
and candidate.json checksum. See the [release checklist](docs/release-checklist.md).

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

- `entrypoints/`: WXT content script, background handler and popup document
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
behavior, browser targets and ordered issues. The [store descriptions](distribution/store-listings.md)
are drafts until validation and publication.

## Roadmap

See `ROADMAP.md` (includes mobile companion app exploration).

## Contributing and Support

- Contributing: `CONTRIBUTING.md`
- Security: `SECURITY.md`
- Support: `SUPPORT.md`
- Code of Conduct: `CODE_OF_CONDUCT.md`

## License

GPL-3.0-or-later. See `LICENSE`.
