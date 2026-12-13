# Task: #25 DOM-free filtering core

## Source and scope

[Issue #25](https://github.com/yasingedik/cleanedin/issues/25) follows #24
(merged in #48). Branch `refactor/25-pure-filtering` from
`develop/modular-extension` at `d5d828bf44180768b564e45e8231e36aee325636`.
Separate facts, identity/revision and DOM handles. Keep classification DOM
queries until #26 and scheduling/caching until #29.

## Acceptance plan

| Criterion | Owner | Check | Result |
| --- | --- | --- | --- |
| No DOM libs or browser mocks | Core and LinkedIn evaluation | ES-only typecheck, Node decision suite | Focused checks passed |
| No host APIs or site vocabulary in core | Import boundaries | Lint and isolated compilation | Focused checks passed |
| Equivalent decisions and explanations | LinkedIn predicates, renderer | #20 fixtures, overlapping hides and Show, inclusion | Focused checks passed |
| Unknowns and missing timestamps explicit | Facts and clock | Missing, unparsed, equality and elapsed time | Focused checks passed |
| No handles in evaluation | Post types and function signature | Negative type tests, extraction fixtures | Focused checks passed |

## Baseline and decisions

The existing decision keeps only its first match. The badge inspects
membership in a different order, so it must use the primary reason directly.
Classified category order remains the tie breaker. Time must be sampled once
per evaluation so a relative age exactly at the limit stays visible.

## Validation and handoff

Context and doctor passed on Node 24.24.0. Installed Chromium needs hosted CI.
The ES-only compile and 11 Node cases passed with `npm run test:core`.
`npm run typecheck` checked the negative input contracts. Baseline fixtures
passed, including priority and badge text. The fingerprint covers extracted
fields, not all DOM changes. See the PR for final results and tested commit.
