# Firefox recovery and shared Safari regressions

## Source and scope

From develop/modular-extension at 48ca06895bd7ab19a6d49555f9251064ad3aca12 (merged #65), branch test/32-34-browser-recovery. Extend existing synthetic and installed checks. No signed profiles or live accounts.

## Acceptance plan

### [Issue #32](https://github.com/yasingedik/cleanedin/issues/32)

- The generated add-on installs and its background handler starts.
- Storage, patch messaging, change propagation, restarts, popup and feed injection work in Firefox.
- The common product smoke suite covers navigation, filtering, Show once and settings persistence.
- Current LinkedIn desktop markup passes a recorded live smoke check.
- No Playwright webpage-only run is presented as proof of installed Firefox extension support.

Require toolbar edits, revoked access and restored rules in each installed Firefox report. Native prompts, signed restart and live markup remain manual.

### [Issue #33](https://github.com/yasingedik/cleanedin/issues/33)

- An actual Safari Web Extension installs and runs on the documented macOS/Safari baseline.
- Filtering and settings survive relevant background suspension and browser restart.
- Site-access denied/granted flows produce understandable behavior and successful recovery.
- Shared LinkedIn/core modules remain shared; Safari-specific changes stay at platform/distribution boundaries.
- A recorded live LinkedIn smoke test passes in Safari; packaging instructions and test evidence are attached.

Exercise the local adapter across denial, recreation, watch disposal and backup restore with a fake API. macOS registration alone cannot verify Safari enablement, restart, site prompts or live use.

### [Issue #34](https://github.com/yasingedik/cleanedin/issues/34)

- Actual Safari extension testing is recorded for iPhone and iPad with OS/browser versions.
- Filtering, Show once, settings changes and import/export or their documented supported UI paths work.
- No desktop rail or drag/resize assumption makes controls unusable on mobile.
- Mobile DOM changes are isolated in LinkedIn layout variants, not browser copies of the core.
- Touch, orientation changes, resume and granted/revoked site access pass the release smoke checklist.

Exercise a narrow viewport, reduced height and resume while editing in the Chromium touch fixture. Actual software keyboards, iPhone and iPad Safari and mobile LinkedIn markup remain manual.

## Validation and handoff

Node 24 focused platform and candidate tests passed. The temporary Firefox install passed locally on 128.0, 153.9.0 ESR and 162.0.1 with geckodriver 0.37.1. The ESR PrivateBrowsingUtils shutdown diagnostic also reproduced in a profile without the add-on after downloading a synthetic JSON blob. Keep extension error checks enabled. See the PR checks against develop/modular-extension for full results. Keep the issues open until all manual gates have evidence.
