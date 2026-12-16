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

Pending implementation. Keep #32 through #36 open for release evidence.
