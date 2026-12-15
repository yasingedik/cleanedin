# Modular extension architecture

Status: accepted implementation contract for [#19](https://github.com/yasingedik/cleanedin/issues/19), subject to PR review.
Release tracker: [#18](https://github.com/yasingedik/cleanedin/issues/18).
Support, behavior, and completion contract: [modular release scope](modular-release.md).

This document describes the current implementation and the target for the next
modular release. Target modules are planned, not already implemented. Start with
folders in one TypeScript repository; separate packages require an actual reuse
or independent-versioning need.

## Verified baseline

The implementation starts at
[`99ce53374de3c32702b8f45ded220fe3925e159d`](https://github.com/yasingedik/cleanedin/commit/99ce53374de3c32702b8f45ded220fe3925e159d),
the `main` head inspected on September 9, 2026. The extension and manifest are
version **0.1.11**, and the settings schema is **6**. Node **24** is the build/CI
baseline. The earlier review used `4498d2d`; only `package.json` and
`package-lock.json` changed between those revisions, including Vitest moving to
5.0.0. New baseline test results belong to [#20](https://github.com/yasingedik/cleanedin/issues/20);
the previous review's passing CI is not proof that this newer revision passes.

Source anchors: [manifest](../manifest.json), [package](../package.json),
[settings schema](../src/settings/schema.ts), and [CI](../.github/workflows/ci.yml).
Baseline source paths below may move as later issues are completed.

## Current execution model

[WXT](../wxt.config.ts) combines [shared metadata](../manifest.json) with
[entrypoints](../entrypoints/) to generate the MV3 manifest. The Chromium
[production build](../scripts/build.mjs) writes to `dist/`. The Firefox MV3 target uses WXT background scripts (a
nonpersistent event page), a stable Gecko ID for sync, a 128.0 minimum and
no developer data collection. Both register the same writer synchronously.
Firefox packaging and [installed tests](local-browser-testing.md#firefox-desktop-mv3-candidate)
are separate from Chrome publishing. Each tab owns its
filtering state. The toolbar popup and the in-feed iframe load the same
`popup.html` in separate documents. Only this document is web-accessible to
LinkedIn; its script and stylesheet load within the extension origin.
The background handler serializes edits, imports and install/update initialization. Filtering reads the
rendered DOM; it is not a network blocker.

```mermaid
flowchart TD
  M["Generated manifest"] -->|"Static JS and CSS"| C["Content controller"]
  M --> B["Background worker"]
  M --> P
  P["Popup and embedded settings"] -->|"Validated edits"| B
  B -->|"Changed keys"| S["Extension storage"]
  S -->|"Snapshots"| P
  S --> C
  C --> D["Feed discovery and observer"]
  D --> O["Scoped DOM observations"]
  O --> E["LinkedIn semantic rules"]
  E --> V["Visibility decision"]
  V --> R["Post rendering"]
  R --> DOM["LinkedIn DOM"]
  DOM -->|"Mutations"| D
```

1. The browser injects [one standalone content script](../entrypoints/content.ts)
   at `document_idle` on `https://www.linkedin.com/*`, with a namespaced
   stylesheet registered in the same manifest entry. Initial non-feed pages
   need the controller for later same-document navigation.
2. [The controller](../src/application/content-controller.ts) watches routes.
   On a supported route it subscribes before reading settings, then starts one
   [feed session](../src/content/index.ts) for both filtering and the panel.
3. [Feed discovery](../src/sites/linkedin/feed-root.ts) separates a post's outer
   `renderRoot` from its inner `featureRoot`. Structural fallbacks help when
   selectors fail. [The observer](../src/content/observer.ts) maps text,
   child and selected attribute changes to owning cards and detects feed replacement.
4. The [extraction adapter](../src/content/extractor.ts) passes plain
   [observations](../src/sites/linkedin/observations.ts) and a clock sample to
   [interpretation](../src/features/linkedin/interpret.ts). [Metadata](../src/features/linkedin/metadata.ts)
   interprets relationship, profile, actor and age signals. The [classifier](../src/features/linkedin/classifier.ts)
   returns ordered categories and the evidence behind each match.
5. [The LinkedIn predicates](../src/features/linkedin/decision.ts) pass matches
   to the [filtering core](../src/core/filtering.ts). It returns all matches
   in priority order and selects the first as the primary explanation. [Rendering](../src/ui/post-effects.ts)
   changes visibility and adds a badge with a temporary reveal action.
6. [Shared controls](../src/ui/settings-view.ts) queue edits via the
   [settings model](../src/ui/settings-model.ts) and
   [the settings client](../src/settings/commands.ts). Change notifications reload
   settings and reevaluate posts. Route resets dispose observers, timers,
   panel/badge state, and temporary reveals.

Each entrypoint constructs a [WXT adapter](../src/platform/webextension.ts)
and injects only the [contracts](../src/platform/contracts.ts) its consumers
need. The adapter exposes durable local storage, optional sync, subscriptions,
asset URLs, installation events and request/reply messaging.

### Settings writes and conflicts

The [writer](../src/settings/commands.ts) registers synchronously on every
background start. It accepts only messages from this extension's exact
`popup.html` URL and ID, including the embedded document. Edits use a strict
[field allowlist](../src/settings/patch.ts); file imports retain their own
legacy validation. Neither accepts arbitrary storage writes.

- Installation, edits and imports share a FIFO queue. Each operation reads
  durable state **inside** the queue. Only changed storage keys are written.
  For two local edits to the same field the last successful assignment in
  receipt order wins. Category, connection, profile and age entries merge
  individually. A keyword or name list is one field.
- External sync changes visible at read time participate in that merge.
  For a racing external write the browser's last stored value wins per
  storage key. A map is one storage key: simultaneous changes across devices
  can replace the whole map. There is no atomic compare-and-swap. Storage
  notifications refresh each UI and feed without writing back.
- A success reply means every requested write resolved or the value already
  matched. On error the writer waits for both areas before continuing;
  one area may have succeeded. Retry absolute values, never toggle commands.
  Replaying an unchanged assignment performs no write. After an intervening
  conflicting edit, a retry counts as a new assignment. Unacknowledged
  operations are not guaranteed to survive worker termination.
- The UI keeps drafts and pending edits over live snapshots. A failed patch
  is retried with the next edit in that document. A successful import replaces
  pending failed changes. A restarted worker reads storage on its next request.
  Feed processing uses the tab's cached snapshot, even with the worker stopped.

With no sync API, common settings use their existing keys in extension local
storage. Private lists always stay local. A failed call is an error, never
a reason to change stores or report a successful save. The settings repository owns schema 6, migration and import/export. A revision-aware
watch subscribes before reading and discards reads invalidated by intervening
changes. Panel geometry migrates from LinkedIn page storage to extension local
storage on first panel mount. A stored `{}` string marks the migration as
complete if the page had no valid geometry. The
legacy key is retained for rollback and never written by the new implementation.
Section state remains in extension-origin localStorage. In-memory browser
implementations are test inputs only.

The [site adapter](../src/sites/linkedin/panel-mount.ts) finds the rail,
insertion point and width references for the [panel host](../src/ui/panel-host.ts).

### Feed changes and scheduling

The feed observer watches character data, child lists and the site adapter's
`POST_ATTRIBUTES`. UI changes, renderer classes, styles and diagnostic attributes
do not trigger a new decision. The document observer watches only child lists
for removal and feed discovery. Routine edits read the affected card. A late
feed can replace the startup body fallback. The adapter rejects known feed
containers and wrappers spanning independent cards.

The [scheduler](../src/application/scheduler.ts) coalesces dirty roots for
80 ms, processes at most 12 cards per turn and yields to the event loop.
After 128 pending roots it switches to a reconciliation pass. Discovery
queries the current feed once and resolves candidates as batches advance.
The pass also revisits tracked cards that lost their discovery markers.
Queue limits bound pending cards, not the size of the DOM or selector results.

The [tracker](../src/application/post-tracker.ts) keeps an iterable set of live
roots and weakly keyed extraction records. Settings changes and resume reuse
facts with a fresh clock. While the age rule is active and the page is visible,
a minute tick also schedules a pass. For the same post and timestamp signal,
editing a caption preserves the publication time inferred from a relative
label. Feed replacement cancels old batches and releases owned effects.

### Feed diagnostics

The [in-feed panel](../src/ui/feed-status.ts) shows the status for this route.
**Download report** saves a local JSON snapshot on a user click. Debug mode
is not required. The [collector](../src/application/diagnostics.ts) keeps
only scalar counters, emits status changes rather than per-card UI updates,
and resets when the session ends. There is no upload, storage key, page
message or additional feed scan. No text, names, settings, post IDs, URLs,
selectors, timestamps or raw errors are in the report. The separate settings
backup still includes private lists.

| Field | Meaning in report version 1 |
| --- | --- |
| `status` | `checking` during the first five seconds without cards; `no-posts` after that if none are tracked (empty or unsupported); `limited` if any current layout is uncertain; otherwise `reading`. Hidden count does not determine status. |
| `discovered` | Card roots delivered by observation, including repeated visits. |
| `extracted` | Successful reads, including unchanged revisions. Excludes click-time identity checks. |
| `evaluations` | Visibility decisions, including settings, age and resume passes over cached facts. |
| `unknownStructures` | Reads with uncertain layout. An unlabelled recognized post does not count. A selector miss with no candidate gives zero reads and a separate no-posts state. |
| `fallbacks` | Entries into body fallback plus reads of cards accepted only by the action cluster fallback. |
| `queueRuns`, `maxQueueMs` | Completed observer or cached reevaluation runs and longest elapsed time rounded to ms, from first schedule to drain. Includes debounce, yields and tab throttling. Cancelled runs do not count. |
| `tracked`, `uncertain`, `hidden` | Current attached cards, those with uncertain structure, and those hidden by CleanedIn after reveals. Removal and feed replacement release these counts. |

The [workload and measurements](ai/tasks/30-feed-diagnostics.md) distinguish
component timings from the elapsed queue duration in a live report.

### Navigation and disposal

The [site policy](../src/sites/linkedin/routes.ts) accepts only the home feed
(`/`, `/feed`, `/feed/`) on the manifest's existing LinkedIn origin. Filtering
and the panel both exclude `/feedback`, individual post detail pages and other
sections. Only the LinkedIn origin can supply panel preferences: an expanded
injection scope must never consume another origin's legacy layout or mark it as
migrated. Path or query changes start a new session. A fragment jump or
history state change at the same URL preserves Show once.

The [route monitor](../src/application/route-monitor.ts) listens for native
entry changes where available, popstate, pageshow and resume. One 500 ms
URL check covers missing page-world push/replace notifications. It reads no
feed data and stops while hidden or suspended. In a host without entry
events a route that starts and ends between checks may go unobserved.
Visibility return checks the current URL immediately and refreshes settings
if the route is unchanged. No history patch, page-world injection, worker
wake-up or additional permission is required.

Leaving invalidates a generation before disposing the subscription, queued
observer work, effects, timers, panel and pointer/message listeners. Delayed
settings and panel reads check both generation and live URL. Pagehide tears
down the feed. For a cached document, the monitor stays suspended until
pageshow starts one fresh session. Runtime invalidation stops the monitor too.

## Target runtime

Use WXT for builds and entrypoint wiring, with explicit MV3 browser targets.
Inject a directly loadable content bundle. Source sharing does not require
runtime chunk sharing between the popup, background, and content contexts.

The arrows below show runtime calls and data flow, not an inheritance hierarchy
or separate services.

```mermaid
flowchart TD
  E["Content entrypoint"] --> A["Tab controller"]
  A --> S["Settings client"]
  S --> P["Browser adapter"]
  P --> B["Background settings writer"]
  B --> ST["Durable extension storage"]
  A --> L["LinkedIn DOM adapter"]
  L --> F["LinkedIn facts and semantic rules"]
  F --> C["Pure filtering core"]
  C --> R["Shared post effects"]
  R --> D["LinkedIn DOM"]
  D -->|"Changed posts"| A
  U["Shared settings UI"] --> S
  ST -->|"Changed snapshot"| A
```

The background is an event handler, not the owner of the feed. Each tab caches
settings and post facts, so ordinary filtering continues while the background is
suspended. Settings messages carry small validated patches; posts do not make
background round trips.

### Module ownership and allowed dependencies

Allowed dependencies are public interfaces; a module must not reach into another
module's private files. `platform/contracts` contains generic storage/messaging
ports, not browser globals. Runtime dependencies and type-only imports follow
the same architectural direction.

| Module | Owns | Allowed internal dependencies | Forbidden |
| --- | --- | --- | --- |
| `core/` | Generic predicates, text matching, decision reduction, typed reasons and time inputs | Other core modules | DOM, browser/WXT APIs, LinkedIn selectors or vocabulary |
| `features/linkedin/` | LinkedIn facts, category vocabulary, relationship semantics, evidence interpretation and filter definitions | Core | DOM queries, platform implementations, UI |
| `sites/linkedin/` | Selectors, route recognition, layout variants, extraction, identity evidence and mount discovery | Core types, LinkedIn feature types | Storage writes, popup controls, browser-brand layout selection |
| `settings/` | Defaults, validation, migrations, import/export, snapshots and patch semantics | Core, LinkedIn filter definitions, platform contracts | Page DOM, UI, concrete browser adapter |
| `application/` | Lifecycle, scheduling, invalidation, cached facts and orchestration | Core, feature APIs, settings APIs, injected site/UI contracts, platform contracts | Hardcoded selectors, direct extension APIs, concrete host construction |
| `ui/` | Shared settings view, badges, accessible controls, styles, post effects and panel layout | Core types, feature definitions, settings public interfaces | Rule matching, direct storage/browser APIs, LinkedIn selectors |
| `platform/` | Generic ports and their WebExtension implementations, API capabilities and asset URLs | Its own contracts | LinkedIn vocabulary, filtering, DOM layout, settings policy |
| `entrypoints/` | Dependency construction and synchronous registration of lifecycle handlers | All public module APIs | Business logic or selectors |
| `distribution/` and build configuration | Browser manifests, store metadata and packaging | Build utilities and target metadata | Runtime filter implementation |

Concrete LinkedIn adapters and UI hosts are selected in entrypoints and injected
into the controller. Layout detection follows observed DOM, not Chrome/Firefox/
Safari names. Keep browser-specific overrides small and justified by a tested
API or packaging difference.

### Initial source mapping

| Current implementation | Target owner |
| --- | --- |
| Matching and decision reduction in `src/core/filtering.ts` | `src/core/` |
| Typed facts, filter predicates and explanation order | `src/features/linkedin/` |
| Category definitions, metadata and interpretation of observations | `src/features/linkedin/` |
| DOM selectors, scoped observations, feed roots, identity and rail detection | `src/sites/linkedin/` |
| Route controller, feed session and observer lifecycle | `src/application/` |
| Defaults and migrations in `src/settings/schema.ts` | `src/settings/` |
| Browser mechanisms in `src/platform/webextension.ts` | `src/platform/` |
| Post effects, badges, settings controls and panel layout | `src/ui/` |
| Content/background/popup registration and construction | `entrypoints/` |
| Manifest generation and production build | `wxt.config.ts` and target metadata |

### Filtering contract

The [extraction record](../src/sites/linkedin/post.ts) keeps render and content
handles separate from [plain facts](../src/features/linkedin/types.ts).
[Post scope](../src/sites/linkedin/scope.ts) excludes comments and quoted cards.
The post's own commentary remains searchable but is not actor or activity
metadata. [Identity](../src/sites/linkedin/post-id.ts) reports its source:
a canonical post URN is strong, an opaque update URL or generated fallback
is weak. A recognized comment key may encode the owning post URN.
The content revision fingerprints observations, independent of the clock;
a changed card is read again, but unchanged identity, handles, feature view
and revision allow reuse of the prior interpretation.

[Classification](../src/features/linkedin/observations.ts) exposes signal
codes per label without copying raw text into evidence. An unknown container,
missing metadata and a recognized post with no labels are distinct. Only
facts, settings and a caller supplied clock enter evaluation. Empty labels mean unclassified. Unknown
relationships and publication time are null. A timestamp marker can exist even
when its text is unreadable. Relative ages use the same clock sample for
extraction and first evaluation, so equality never hides a post.

The [adapter](../src/sites/linkedin/observations.ts) recognizes article,
update and supported list layouts, post URNs, update links and serving markers.
A generic update ID or an action cluster alone can locate a candidate but
cannot establish a known layout. No candidate means no hide.

For an unknown layout, [interpretation](../src/features/linkedin/interpret.ts)
keeps raw classifier evidence separate from facts eligible to hide. Multiple
weak guesses or high confidence alone cannot hide the card. Only these
independent signals can trigger an enabled rule:

- Explicit ad markers, a video element, a poll form, a carousel role or an
  explicit activity attribute. A progress bar or document link alone is insufficient.
- A positive literal exclude hit or whole-name hit in scoped lead/text, using
  the existing 520-character limit for names. Missing include terms, inferred
  actor names, connection and profile guesses do not qualify.
- A readable dedicated timestamp exceeding the limit. Relative words in
  unstructured prose cannot supply the age.

Recognized cards retain the existing category and filter behavior. The
[regression fixtures](../tests/fixtures/diagnostics.test.ts) cover the new
exceptions. Each matching filter contributes a typed reason with its own context.
Categories keep classifier order, followed by include miss, exclude hit,
hidden name, connection, profile and age. Show never cancels a hide.
### Post effects and Show once

The controller creates one [PostEffects](../src/ui/post-effects.ts) per route.
Each render root owns its own [badge](../src/ui/hidden-badge.ts). Its text and
tone use only the primary reason and display context. Names and keywords are
literal text, never HTML. Debug reason codes omit those values. Unchanged
cards keep their button and incur no DOM writes, including on settings refresh.

A native button rechecks live identity on activation. Confirmed post IDs
share a reveal across copies and replacements on the same route. A weak
identity requires the same render root, feature node, ID and observation
revision. Losing any one invalidates that override. Neither changes the
underlying decision or writes settings.

The observer skips extension controls and reports subtrees detached or moved
out of the feed, including a removed feed. Cleanup releases listeners, badges and
owned attributes. Page classes and inline styles are left alone. Only the
strong ID override outlives a removed post. Route disposal clears it too.

### Lifecycle and data ownership

1. Subscribe to settings changes before the initial read, or use a revision-aware
   read/subscribe handshake. Validate and migrate through the settings service.
2. Observe supported routes without assuming an isolated-world history patch
   intercepts page scripts. Cover page-world push/replace state, back/forward,
   page restore, and resume. Pause any periodic URL check while hidden.
3. Discover render/feature handles, extract observations, interpret LinkedIn
   semantics, and evaluate pure predicates with an explicit clock.
4. Apply idempotent effects. Unchanged decisions do not write DOM. Preserve the
   page's own elements and styles when reversing extension effects.
5. Invalidate affected posts for relevant text/attribute changes, node reuse,
   removal, or root replacement. Distinguish node identity from content revision.
   Ignore extension-only changes without ignoring mixed page mutations.
6. Reevaluate cached facts for settings changes. Time-sensitive decisions are
   refreshed on resume or a bounded age check. Yield between bounded batches.
7. Dispose route-owned observers, timers, effects, panels, and reveal overrides.
   A generation token prevents stale asynchronous activation from changing a
   newer route.

| State | Owner and lifetime |
| --- | --- |
| User preferences and schema version | Settings service backed by durable extension storage |
| Optional browser sync | Explicit platform capability and settings policy; no promise of cross-browser account sync |
| Pending user patches | Background writer with durable acknowledgments, validation, and retry semantics |
| Tracked DOM handles | Route tracker and effects map; prune on removal, clear on replacement or disposal |
| Temporary reveals | Route-scoped effects; conservative handling of fallback identities |
| Panel geometry and section preferences | Local extension preferences, migrated from existing locations where required |
| Diagnostics | Local, bounded counters; no routine feed text, names, keyword lists or tokens |

The [popup entry](../src/popup/index.ts) mounts the same view in both documents.
Each instance overlays pending patches on watched snapshots and preserves
unfinished text. The background writer serializes changes. Section preferences
stay separate from filter data. The content session can filter without a panel.

We retained the extension iframe. Shadow DOM would isolate styles but leave
the controls in the site's document. The cross-origin frame keeps names and
keywords out of that document. Only popup.html needs to be web-accessible,
only on the LinkedIn origin. The tradeoff is a separate focus context and
explicit sizing. The child sends only a height to the exact LinkedIn origin.
The [receiver](../src/ui/panel-message.ts) checks frame window, URL, extension
origin, exact message shape and integer range (1 to 8192 CSS pixels). No
settings command passes through the parent. On browsers without moveBefore,
changing parents can reload the frame and discard uncommitted text.

The panel host uses the site adapter for rail placement, floats if no rail
exists and uses a collapsed control at widths up to 600px or heights below
350px. Compact display never saves over desktop geometry.
See [host checks](ai/tasks/31-settings-hosts.md).

### Boundary enforcement

[ESLint](../eslint.config.mjs) restricts extension globals, page storage,
WXT imports and concrete adapter imports in shared code. Entrypoints wire
the adapter; product code depends on contracts. The core imports only core
code; LinkedIn evaluation can also import the core. `npm run test:core` compiles
both layers against ES2022 without DOM or ambient browser types and runs
decision and semantic tests in Node. The application typecheck also checks that
[DOM-bearing inputs are rejected](../tests/types/decision.ts). Every later PR must state which boundary changed. An exception
requires an architecture update and a reason; folder moves alone do not satisfy
the design.

## Separate compatibility gates

| Gate | What must be demonstrated | Owning issues |
| --- | --- | --- |
| Browser API compatibility | Injection, storage, permissions, messaging and background lifecycle in a real extension host | #22, #24, #32, #33, #34 |
| LinkedIn DOM compatibility | Discovery and extraction for actual supported page variants, with positive/negative sanitized fixtures | #20, #26, #28, #29, #34 |
| Store packaging and distribution | Correct manifest, stable identity, tested artifacts, signing and accepted listings | #35, #36 |

A compiled bundle does not prove DOM compatibility. A WebKit webpage test does
not prove Safari extension integration. See the [release gates](modular-release.md#completion-and-release-gates)
for the final acceptance standard.
