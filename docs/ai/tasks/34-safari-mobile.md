# Task: [#34 Safari iPhone and iPad](https://github.com/yasingedik/cleanedin/issues/34)

[PR #58](https://github.com/yasingedik/cleanedin/pull/58) merged at
4f934f128ac207d73a23a18bd082cab4d2a05be3 on develop/modular-extension.
Tree matches tested PR head. Branch feat/34-safari-mobile. Desktop #33
still needs an interactive check. No signing, publishing or native LinkedIn app.

| Criterion | Owner and evidence | Status |
| --- | --- | --- |
| Actual Safari extension testing is recorded for iPhone and iPad with OS/browser versions. | Xcode, simulator installation records, enabled Safari checks | Interactive testing pending |
| Filtering, Show once, settings changes and import/export or their documented supported UI paths work. | Installed Chromium touch regression and Safari checklist | Safari pending |
| No desktop rail or drag/resize assumption makes controls unusable on mobile. | Shared compact panel, portrait and landscape tests | tests/e2e/touch-panel.spec.ts; interactive Safari pending |
| Mobile DOM changes are isolated in LinkedIn layout variants, not browser copies of the core. | Reuse existing LinkedIn adapter, no speculative selectors | No authenticated mobile DOM available |
| Touch, orientation changes, resume and granted/revoked site access pass the release smoke checklist. | Interactive iPhone and iPad procedures | Pending both |

Node 24.24.0 context and doctor passed. Linux has no Xcode or Chromium.
Use CI for real builds. Existing desktop breakpoints miss landscape phones
and wide touch tablets. Keep the same Safari MV3 assets and local storage.
See the PR to develop/modular-extension for test results and revision.
Keep #34 open for the live device matrix and sanitized observed fixtures.
