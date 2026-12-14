# Task: #28 SPA navigation and content lifecycle

## Source and scope

[Issue #28](https://github.com/yasingedik/cleanedin/issues/28) follows #27,
merged via [#51](https://github.com/yasingedik/cleanedin/pull/51).
Branch `refactor/28-spa-lifecycle` from `develop/modular-extension`
at `d0a4b6ba53e263d10c0b65693fb06986de8e2451`. Replace the isolated history patch and
dispose route-owned work. Mutation scheduling and caching remain in #29.

## Acceptance plan

| Criterion | Owner | Observable check | Result |
| --- | --- | --- | --- |
| Entering feed from another page activates once | Controller and site policy | Count sessions, badges and panel mounts | Unit and feed fixtures passed; installed evidence on PR |
| Leaving and returning resets observers, panels and reveal state | Feed session | Leave with Show once active, add an ad off-feed, reenter | Delayed panel, drag and queue checks passed; installed evidence on PR |
| Real page-world pushState and replaceState | Route monitor | Installed extension on intercepted LinkedIn origin | See navigation.spec.ts and hosted result on PR |
| Back/forward and restore without duplicate observers | Route monitor | History traversal, pagehide/pageshow and repeated resume | Repeated restore fixture passed; traversal and round trip in CI |
| Stale async work cannot render; polling pauses while hidden | Generation guards | Delayed settings and panel, hidden clock, disposal | Fake clock, stale snapshot, returning URL and late panel passed |

## Baseline and decisions

The isolated history patch can miss page-world calls. The previous route checks
disagreed on /feed and accepted /feedback for filtering. Use the same feed
policy for settings activation, filtering and panel. No new permissions,
page script, background messages or settings changes.

The first hosted run exposed a layout migration when the test manifest added
a loopback origin. Panel construction now requires the LinkedIn origin. The
existing full-storage equality assertion remains intact.

## Implementation

- Extracted URL observation, policy and generation-scoped controller.
- Invalidated pending reads and disposed subscriptions, timers, observers, effects and panel handlers.
- Added [navigation contract](../../architecture.md#navigation-and-disposal) and installed Chromium coverage.

## Validation and handoff

Clean base, Node 24.24.0. Context and doctor passed. Chromium is unavailable
locally. The PR targeting `develop/modular-extension` records the exact revision
and hosted results for `npm run ai:check -- --full`. Run `npm run ai:check` locally.
Next: #29 can build on the feed session and its current-generation predicate.
