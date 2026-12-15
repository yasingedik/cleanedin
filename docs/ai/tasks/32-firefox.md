# Task: [#32 Firefox desktop](https://github.com/yasingedik/cleanedin/issues/32)

#31 merged as [#56](https://github.com/yasingedik/cleanedin/pull/56).
Base develop/modular-extension at 53801f9266f993a523174b80e32f6bb039b9b7c2.
Branch feat/32-firefox-desktop. Node 24.24.0 context and doctor passed.
Firefox and geckodriver are unavailable locally. CI must run the actual add-on.

| Criterion | Owner | Evidence |
| --- | --- | --- |
| The generated add-on installs and its background handler starts. | WXT Firefox MV3 archive | Install exact archive via geckodriver and verify ID and settings write |
| Storage, patch messaging, change propagation, restarts, popup and feed injection work in Firefox. | Shared platform, installed test | Stop event page, change a setting, verify wake and stored state |
| The common product smoke suite covers navigation, filtering, Show once and settings persistence. | Installed browser tests | Exercise same routes and feed fixture as Chromium, reopen settings |
| Current LinkedIn desktop markup passes a recorded live smoke check. | Manual Firefox check | Pending: requires an authenticated Firefox desktop session |
| No Playwright webpage-only run is presented as proof of installed Firefox extension support. | CI | Record Firefox version and archive digest in the Firefox job |

## Handoff

Keep the existing Chrome release flow separate. Store signing and submission are out of scope.
See the PR against develop/modular-extension for tested revision, job evidence and remaining checks.
