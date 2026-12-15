# Safari desktop development build

Target: Safari 18 on macOS 15 and later. Minimum and current versions need
separate runtime evidence. For [iPhone and iPad](mobile.md) use the separate Simulator build. No App Store submission here.

Use [Apple's Xcode packager](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)
so CI and a developer Mac can inspect the same host and embedded extension
without an App Store upload. The development bundle ID is
`io.github.yasingedik.CleanedIn`. It is not a reserved App Store identity.
Distribution requires an Apple developer team, registered identifiers and
signing; keep credentials out of this repository.

## Build

1. Install Node 24 and full Xcode with the macOS SDK and
   `xcrun safari-web-extension-packager` (formerly safari-web-extension-converter; CI selects Xcode 26.3). Select it in
   Xcode Settings → Locations, finish first launch, then run `npm ci`.
2. Run `npm run package:safari` from the repository root. This builds and
   checks the Safari MV3 files, generates a fresh macOS Swift project in
   `.output/safari-xcode-*/`, and builds an ad hoc signed host and extension
   for local development. Use the printed app path for testing. Do not edit
   the generated project as a source of truth. If using Xcode directly, use
   the macOS host scheme and configure your team for both targets.
3. CI adds `-- --register` on a disposable macOS runner to verify PluginKit
   registration. It archives `.output/CleanedIn-macOS.zip` and
   `.output/safari-evidence.json`. The latter records versions, IDs, source
   revision and SHA256. Registration is not Safari enablement. Prefer building
   locally; the CI app is neither Developer ID signed nor notarized.

On other platforms, `npm run build:safari` and `npm run test:build:safari`
check the web bundle only. Chrome dist and Firefox archives are not inputs.

## Enable and record a live check

Follow [Apple's development instructions](https://developer.apple.com/documentation/safariservices/building-and-testing-a-safari-web-extension).
Use a test profile with an authenticated LinkedIn account. Run the local
containing app once. For local development without an Apple signature,
enable developer features in Safari Settings → Advanced, then **Allow
unsigned extensions** in Settings → Developer. This resets on Safari quit.
Enable CleanedIn in Settings → Extensions. Restore your previous settings
after the check. Do not change system security settings.

1. Deny access to www.linkedin.com. Reload the feed and confirm no injected
   panel or filtering. Check the toolbar for recovery instructions, then
   allow only www.linkedin.com and reload. Check that the panel appears.
2. Visit Jobs, navigate to Feed, scroll for new cards and verify a promoted
   card hides. Use Show once. Leave the feed and return; confirm filtering
   resumes. Record a missing card type as unverified.
3. Save a category change and a synthetic keyword in the popup. Confirm the
   panel and feed update. Change a different category in the panel. Reopen
   the toolbar and verify both edits. No cross-device sync is promised.
4. Close inspectors and the toolbar, navigate away and let the background
   page unload. Confirm it is absent in Safari's Develop extension background
   pages list. Save another edit, verify wake and persistence. If suspension
   cannot be observed, leave this check open.
5. Quit Safari fully. Reopen, restore the unsigned development setting if
   necessary and enable the same extension without reinstalling it. Confirm
   the saved category, keyword and filtering survive. Revoke then regrant
   access, reload, and check recovery without duplicate panels.
6. Record on [#33](https://github.com/yasingedik/cleanedin/issues/33):
   date, revision, OS, Safari, Xcode, bundle IDs, archive SHA256, signing
   mode, pass/fail/blocked for each step and any recovery needed. Attach
   only sanitized evidence, never feed text, profiles, cookies or exports.
   Restore original rules and access. No runtime result is implied by CI.
