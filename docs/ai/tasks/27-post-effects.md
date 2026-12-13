# Task: #27 Post effects and temporary reveals

## Source and scope

[Issue #27](https://github.com/yasingedik/cleanedin/issues/27) follows #26,
merged via [#50](https://github.com/yasingedik/cleanedin/pull/50). Start
`refactor/27-post-effects` from `develop/modular-extension` at
`ae152ee5a79a38026cfb1e52fe65515f82ccc486`. Separate post rendering from panel layout.
Route detection and general mutation invalidation remain in #28 and #29.

## Acceptance plan

| Criterion | Owner | Observable check | Result |
| --- | --- | --- | --- |
| Repeated evaluation does not duplicate badges or trigger an endless observer loop | Post effects and observer | Record writes and batch mixed page/UI mutations | Zero DOM writes and two expected batches in mixed fixture |
| Show once persists through harmless reevaluation and resets with the route | Route instance | Equivalent evaluation, replacement, disposal and reload | Strong replacement and route reset fixtures; reload in CI |
| Reused nodes and fallback collisions cannot reveal unrelated posts | Identity and revision checks | Repeated IDs, changed root contents, replacement nodes | Collision, stale click, clone and revision fixtures |
| Post removal and route disposal release associated effects | Controller and post effects | Remove a subtree without adding posts, check DOM and stale controls | Card and whole-feed removal, disposal and page-edit fixtures |
| Badge treats names and keywords as text and supports keyboard activation | Native badge button | Literal markup fixtures and installed Chromium | Literal name and keyword fixtures; Enter in Chromium CI |

## Baseline and decisions

The old renderer scanned all badges per evaluation and deleted badges by ID,
even when multiple cards were connected. Settings refresh cleared hiding globally.
Use per-root ownership. Keep canonical IDs for this route only; bind weak
reveals to a specific live root, feature node, identity and content revision.

## Changes

- Split panel, badge and owned post effects. See [contract](../../architecture.md#post-effects-and-show-once).
- Wired cleanup into the existing observer and controller. Debug attributes no longer include raw actor names.
- Strengthened the Chromium test with a numeric URN and a wait for the replacement to be processed.

## Validation and handoff

Clean base. Node 24.24.0, context and doctor passed. Local Chromium is
unavailable. Run `npm run ai:check` locally and `npm run ai:check -- --full`
in hosted CI. See the PR targeting `develop/modular-extension` for final
revision and reports. #28 should dispose effects before a new route activates.
