# Task: #21 WXT and static injection

## Source and scope

- [Issue #21](https://github.com/yasingedik/cleanedin/issues/21) follows #20,
  accepted in [PR #39](https://github.com/yasingedik/cleanedin/pull/39).
- Branch `build/21-wxt-static-injection` from `develop/modular-extension`
  at `edf0d4db11df717099b4f8ee16964f6ef7446944`.
- Replace runtime source delivery with static MV3 registration. Preserve the
  existing filtering policy, settings, identity, popup and packaging contract.
  Platform abstraction, page-world route detection and store releases are later work.

## Acceptance plan

| Criterion | Change | Observable check | Result |
| --- | --- | --- | --- |
| Direct feed, reload and initial non-feed navigation | WXT content entry | Installed Chromium on synthetic pages, including iframe | Pending |
| No source message or Blob import | Remove loader and background source handling | Inspect built content and worker | Passed `test:build` |
| Paths resolve; no content chunk dependency | Generated manifest and CSS | Verify built files and classic script | Passed `test:build` |
| E2E and characterization pass | Keep behavior tests | Full harness | Pending |
| Explicit MV3 on all targets | WXT config and build command | Inspect generated manifests | Chromium, Firefox and Safari emitted MV3 |

## Baseline and decisions

The clean base built with Node 24.24.0 and npm 11.21.3. It generated a loader,
content module and shared storage chunk. The iframe needs a web-accessible
document, but its own scripts and CSS can load from the extension origin.

## Implementation steps

- [x] Replace loader, inline CSS insertion and source fallback with WXT entries.
- [x] Check the generated files and add an installed test for the exact manifest.
- [ ] Confirm the final full profile in the PR before accepting.

## Validation and handoff

`npm ci` and `npm run ai:check` passed locally, including three artifact tests.
`npx playwright test --list` discovered five tests. The local Chromium download
failed, so use the PR's full CI run for installed-browser evidence. The
[base CI run](https://github.com/yasingedik/cleanedin/actions/runs/49060528670)
failed at browser installation on Ubuntu 26.04. Pin CI to Ubuntu 24.04.

A storage refresh could previously process posts on non-feed tabs. Check the
current path after the settings read, before applying any effects. Exercise
both the settings change and a history traversal with synthetic HTML.

`wxt build -b firefox` and `wxt build -b safari` confirm the shared MV3
selection only. Firefox metadata and Safari background configuration and
host validation remain with #32 and #33. See the PR to `develop/modular-extension`
for final CI and review status. #22 follows acceptance.
