# Task: #30 Feed diagnostics and uncertainty

[Issue #30](https://github.com/yasingedik/cleanedin/issues/30) follows #29.
[#53](https://github.com/yasingedik/cleanedin/pull/53) merged into
`develop/modular-extension` at `7e09083b3deeea4a11416c368775c7fad6e7fdcd`, identical tree to its
tested head. Working branch: `refactor/30-feed-diagnostics`. Shared settings UI stays in #31.

| Criterion | Owner | Check | Evidence |
| --- | --- | --- | --- |
| A broken selector fixture produces a visible diagnostic state rather than appearing healthy with zero hidden posts. | Feed session, panel | Late or missing markup and recovery | `tests/fixtures/diagnostics.test.ts` checks timeout, recovery and replacement |
| Known ad/media/engagement fixtures still behave as specified. | LinkedIn interpretation | Existing category fixtures | Original category and classifier fixtures passed |
| Ambiguous structures remain visible under the documented policy. | LinkedIn interpretation and decisions | Weak signals vs independent markers | High confidence guesses remain visible; explicit markers still hide |
| Diagnostics are local and contain no private feed or settings content by default. | Application counters, UI | Canary values, export and logs | 100,000 updates, fixed log messages; see PR for installed download check |
| Performance measurements and diagnostic definitions are documented. | Architecture, workload | Compare counters and baseline | [Report fields](../../architecture.md#feed-diagnostics) and measurements below |

## Baseline and decisions

Node 24.24.0. Clean base; context and doctor passed. Local Chromium missing.
`npm run test:baseline` before edits, medians in ms: growth 25/50/100
83.389, 116.866, 238.069; settings 19.859; mutation burst 42.847.
A selector miss previously generated a console warning only. Unknown structures
could trigger guesses, including include misses and inferred profile matches.

## Measurements

With diagnostics enabled, `npm run test:baseline` medians in ms were
66.492, 84.106 and 191.201 for growth, 14.668 for settings and 32.183
for the burst. One warmup, three runs in jsdom with virtual timers. The
workspace resumed between measurements, so do not infer a speedup.
The workload asserts 210 reads, 610 evaluations and six completed queue runs.
Four settings changes still cause no reads. At completion 50 of 100 cards
are hidden; both counts return to zero on reset. The security test checks
a fixed report shape and one status notification over 100,000 repeated updates.

The first quick run rejected object URLs in the content bundle. The small
JSON download now uses an encoded data URL on a detached link and keeps
the existing standalone bundle check intact.

## Steps and handoff

- Add bounded counters and a separate in-feed status and JSON report.
- Gate uncertain facts on independent evidence; retain known fixture behavior.
- Verify boundedness, privacy, lifecycle, workload and installed Chromium in CI.
- Target `develop/modular-extension`; see PR for tested revision and CI evidence.
