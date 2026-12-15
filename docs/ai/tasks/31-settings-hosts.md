# Task: #31 Shared settings and panel hosts

[Issue #31](https://github.com/yasingedik/cleanedin/issues/31) follows #30, merged via
[#55](https://github.com/yasingedik/cleanedin/pull/55) into `develop/modular-extension`
at `f81f5a40412a14626e5b1ea9dce48bdce753581c`. Its tree matches the tested PR head.
Branch `refactor/31-settings-hosts`. Browser packaging stays in #32 and later.

| Criterion | Owner | Check | Evidence |
| --- | --- | --- | --- |
| Toolbar and in-feed changes stay consistent with no lost updates. | View model | Concurrent edits and drafts | settings-writer.spec.ts |
| Category controls, keyword/name/age controls, import/export, status and section persistence remain available. | Shared view | Both documents, persistence and errors | popup.test.ts, settings-baseline.spec.ts and settings-hosts.spec.ts |
| Keyboard navigation, focus, touch targets and narrow viewport layout pass the documented checks. | Panel host and scoped styles | Keyboard, compact layout and desktop recovery | render.test.ts and settings-hosts.spec.ts |
| LinkedIn rail discovery exists only in the site adapter. | Site adapter | Dependency inspection and rail fixtures | src/content/panel.ts injects sites/linkedin/panel-mount.ts; render.test.ts |
| Post rendering and filtering work when the in-feed panel is disabled or cannot mount; any iframe messages are narrowly validated. | Feed lifecycle and frame protocol | Disabled, rejected and invalid messages | content-lifecycle.test.ts and render.test.ts |

## Baseline and decisions

Node 24.24.0, clean tree, context and doctor passed. Local Chromium unavailable.
Keep the existing extension iframe to isolate controls and private lists. Only
popup.html is already public to the LinkedIn origin. Replace wildcard messages,
check the sender and payload, and keep compact state out of saved geometry.

## Reproduction

1. Run the quick harness, then the full Chromium suite on an installed build.
   Use the intercepted LinkedIn fixture, not a real account.
2. At 320 × 640 open the panel with Enter. Check visible focus, a 44px
   toggle, scrolling and no horizontal clipping. Tab through both views.
   Use Space and Enter on video, edit a keyword, then blur. Check that the
   other document updates without moving focus. Try age and name import.
3. At desktop width check the rail, remove the rail for floating fallback,
   then move and resize with arrows. Shrink and restore the window. Confirm
   geometry survives. Tab to Dock and press Enter with the rail present.
4. Disable the panel and check new ads still hide. Simulate denied storage
   with the popup and lifecycle unit tests. Check malformed messages do
   not resize the frame. See the PR for automated versus manual coverage.

## Handoff

Run focused tests, the quick harness and installed Chromium via CI. See the PR
to `develop/modular-extension` for final revision and results.
