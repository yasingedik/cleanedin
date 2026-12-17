# Task: #62 Offline hardening

[Issue](https://github.com/yasingedik/cleanedin/issues/62) follows merged #61.
Base develop/modular-extension at fa5e73c09455d954b5b2f15adee120cdc263e06f.
Branch fix/62-offline-hardening. Synthetic data only. No store, signing or live checks.

| Criterion | Implementation | Observable validation |
| --- | --- | --- |
| Firefox shutdown | Popup lifetime, platform disposal | Late completions, installed ZIP through driver exit |
| Long scroll | Chromium feed workload | Reused cards, measured heap, tracked count, route cleanup |
| Classification | LinkedIn fixtures | Match evidence and near misses |
| Accessibility | Settings and badges | Keyboard focus, names, status and contrast |
| Store images | Chromium fixture | Two 1280x800 previews from installed extension |
| Release preview | Candidate verifier | Versioned notes, checksums, reject stale inputs |
| Explain rules | Debug badge | Ordered reasons, no new private values, clean removal |

## Baseline

[Firefox log](https://github.com/yasingedik/cleanedin/actions/runs/49728105427/job/153188220392):
popup dead object after last assertion. [Merged CI](https://github.com/yasingedik/cleanedin/actions/runs/49731669320):
Chromium upgrade timed out checking transient Saved status in the background tab.
Node 24 available locally; installed browser checks require hosted CI.

## Validation and handoff

- Guard late save/import/export work and Firefox event disposal. Gate both
  driver streams until exit. Keep status until the next action. The upgrade
  fixture checks activation before editing and keeps both persistence checks.
- Four false positives reproduced before the selector fix: download, read_more,
  add_comment and load-more. Require a separate ad/ads token. All 29 adapter
  checks then passed, including real marker shapes on synthetic layouts.
- Expand debug rules only on demand. Never serialize raw decision payloads.
  Focus follows the disclosure and Show once; switches have stronger borders.
- Run 24 windows of 100 posts with replacements and reuse. Compare retained
  nodes/listeners after garbage collection and record heap size, not a device budget.
- Keep screenshots, notes and checksums outside the verified package file set.
  See [review commands](../../release-checklist.md#offline-review-artifacts).
- Node 24.24 Linux: `npm run ai:check` passed 17 steps on the working tree
  including 135 unit, 116 fixture, 73 security and 4 candidate tests. See
  the PR checks for authoritative results on the committed revision, including
  installed browser tests, screenshots and final package verification.
- [PR #63](https://github.com/yasingedik/cleanedin/pull/63) uses Chromium's
  unpacked installer in one temporary profile and checks a further save after
  restart. Vite 8.4.4 restores the audit. On [36b8747](https://github.com/yasingedik/cleanedin/actions/runs/49950283282)
  all 15 Chromium tests, Firefox 161 through shutdown and macOS registration
  passed. Both Apple runners timed out at the six-minute iPhone host launch.
  Log host and Safari launches separately, allow ten minutes per launch and
  retain the PID, installed bundle, signature and both device requirements.
- Review the PR against develop/modular-extension. Keep #32 through #36 open
  for live, device, signed upgrade and store evidence.
