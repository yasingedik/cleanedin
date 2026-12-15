# Task: [#33 Safari on macOS](https://github.com/yasingedik/cleanedin/issues/33)

## Source and scope

[PR #57](https://github.com/yasingedik/cleanedin/pull/57) merged into
develop/modular-extension as b30bbf8af818e99e3c22d8bb12d21e674cc36143.
Its tree matches the tested Firefox head; #32 still needs a live feed check.
Branch feat/33-safari-macos. macOS only. iOS/iPadOS, distribution signing
and store submission are separate.

| Criterion | Owner and check | Result |
| --- | --- | --- |
| An actual Safari Web Extension installs and runs on the documented macOS/Safari baseline. | Xcode host and embedded appex, registration, then enable in Safari 18 on macOS 15 | Pending Mac session |
| Filtering and settings survive relevant background suspension and browser restart. | Shared writer plus Safari local storage, idle and restart test | Pending Mac session |
| Site-access denied/granted flows produce understandable behavior and successful recovery. | Toolbar guidance, deny/allow/reload | Pending Mac session |
| Shared LinkedIn/core modules remain shared; Safari-specific changes stay at platform/distribution boundaries. | Inspect build, platform tests, run quick harness | Shared code unchanged; platform test and generated manifest checks, see PR for harness results |
| A recorded live LinkedIn smoke test passes in Safari; packaging instructions and test evidence are attached. | Live checklist on a signed-in account | Blocked: no interactive authenticated Safari session |

## Decisions and handoff

Clean tree, Node 24.24.0, context and doctor passed. Linux lacks Xcode.
Use Xcode packaging and macOS CI, with separate interactive validation.
Do not equate successful packaging, registration or synthetic tests with
an enabled Safari extension. See the PR against develop/modular-extension
for revision, CI evidence and remaining checks.

Xcode 16.4 did not expose the newer tool name. The macOS job now selects
Xcode 26.3. Its development app built and registered with PluginKit on
macOS 15.8.3, but the packager flagged the redundant persistent key.
Omit it for MV3 and verify background.scripts without a service worker.
See the PR for the final job and artifact. A Mac tester must still follow
[the live procedure](../../../distribution/safari/README.md) before closure.
