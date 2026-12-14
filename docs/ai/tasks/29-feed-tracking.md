# Task: #29 Changed and recycled posts

## Source and scope

[Issue #29](https://github.com/yasingedik/cleanedin/issues/29) follows #28,
merged via [#52](https://github.com/yasingedik/cleanedin/pull/52). Branch
`refactor/29-feed-tracking` from `develop/modular-extension` at
`e0a1fa0ba375ff9dfb61c46984b9bcf4ff8f6289`. Keep uncertainty policy and diagnostics in #30.

## Acceptance plan

| Criterion | Owner | Check | Evidence |
| --- | --- | --- | --- |
| Text and selected attributes change decisions independently | Feed observer, site adapter | Edit existing text and markers, mix UI and page records | `observer-baseline.test.ts` |
| Reused roots receive fresh facts, identity and reveal state | Tracker, effects | Recycle an already revealed ad | `feed-tracking.test.ts`, `mutations.spec.ts` (CI) |
| Removed cards and replaced feeds release references | Observer and tracker | Remove, move and replace roots, late discovery | `feed-tracking.test.ts` |
| Settings reuse facts and age advances | Tracker and clock | Count reads, cross age boundary, resume | Visible tick and suspended resume fixtures; zero settings reads |
| Bounded work and safe containers | Scheduler, adapter | Burst, long feed, settings and global containers | 149 cards, 1,000 edits, 129 lost identities and baseline counters |

## Baseline and decisions

Node 24.24.0. Clean base, context and doctor passed. Before edits,
`npm run test:baseline` medians (ms) for growth 25/50/100: 73.455,
100.942, 205.251; four settings passes: 944.107; mutation burst: 169.249.
The #20 gap explicitly records missed text and attribute changes. Update its
expectation and leave the recorded JSON intact.

Same environment after changes, one warmup and three repetitions:
67.301, 93.453, 211.607 ms for growth; 17.338 ms for settings and
34.154 ms for mutations. Growth retains the original 25/25/50 new evaluations.
The 100-card median rose 3.1% with added container checks (197.319 to 214.429 ms
range). Settings now make 400 decisions with zero extraction reads. The burst
still yields one callback for ten cards. Timings use jsdom and virtual timers;
they do not measure browser layout or prove a user-facing speedup.

## Implementation and handoff

- Track changes at their owning card and prune on removal or replacement.
- Bound work, yield between batches and reuse facts on settings and age changes.
- `npm run test:baseline`, typecheck, lint and 113 discovery and fixture tests
  passed locally. The original wrapper tests caught a grouped selector ordering
  assumption; the container guard now checks containment regardless of order.
- See the PR for the final `npm run ai:check` and hosted full profile with Chromium.
  Local Chromium is unavailable. See the PR to `develop/modular-extension`
  for revision and results.
