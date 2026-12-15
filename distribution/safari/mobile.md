# Safari on iPhone and iPad

The development targets are iOS 18 and iPadOS 18 or later. Validate the
minimum and current releases separately. The extension runs on the LinkedIn
website in Safari. The native LinkedIn app and other iOS browsers are out
of scope. No live mobile layout is implied by the synthetic feed tests.

## Build and install

Use Node 24, full Xcode (CI uses 26.3) and an installed iOS Simulator
runtime. From the repository root:

```sh
npm ci
npm run package:safari:ios -- --simulate
```

This uses [Apple's packager](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)
with the same Safari MV3 resources as macOS. It builds a Simulator app
for both device families, verifies deployment targets, extension identity,
signature and embedded assets. The optional `--simulate` run creates fresh
devices from available iPhone and iPad configurations, installs the app,
checks its embedded extension, launches the app and Safari and deletes
only the temporary devices. See `.output/safari-mobile-evidence.json` for
versions and results. This cannot confirm Safari has enabled the extension.

- **Interactive Simulator:** omit `-- --simulate` for a build only. Boot a
  device in Simulator and drag the printed .app onto it. For the CI artifact,
  extract the Actions wrapper and then CleanedIn-iOS-Simulator.zip first.
- **Physical devices:** use the printed Xcode project, not the Simulator zip.
  In the host and extension targets select your Apple development team and
  valid signing identifiers (extension ID prefixed with the host ID).
  Set the iOS deployment target to 18.0 and verify both iPhone and iPad are
  supported. Select the connected device and run the host scheme in Xcode.
  Keep signing material local. Rebuild after web changes: resources are copied.
- **Enable:** open the app once. In Settings → Apps → Safari → Extensions
  select CleanedIn, enable it for the test profile and review website access.
  In Safari, use the page menu's Extensions controls on www.linkedin.com.
  [Apple troubleshooting](https://developer.apple.com/documentation/safariservices/troubleshooting-your-safari-web-extension).

## Interactive acceptance

Run these steps in Safari on each form factor. Use a signed-in test account.
Keep the same app installed while checking persistence. Restore settings afterward.

1. Deny LinkedIn access, reload, verify no panel or hidden cards. Grant access
   only for www.linkedin.com, reload, verify a single panel. Revoke and grant
   again. If a link opens the native app, return to the website in Safari.
2. From Jobs navigate to Feed. Scroll until promoted and ordinary cards appear.
   Verify filtering, tap Show once, navigate away and back, and check the
   reveal resets. Confirm new posts are evaluated while scrolling.
3. Tap Open. Use a category, a synthetic keyword, name and age control.
   Confirm saved changes reach the feed and the Safari extension popup.
   Rotate both ways, try iPad split view and the software keyboard. Confirm
   the panel scrolls, remains closable and never requires drag or resize.
4. Use **Data → Export** and verify the JSON file in Files. Change a rule,
   then **Data → Import** and select that file. Confirm the original rule
   returns. Try the standalone popup if the embedded picker is unavailable.
   Record which path works; a success message alone does not prove a download.
5. Background Safari, return, check changes and scroll again. Quit and reopen
   Safari, verify settings and filtering persist locally and only one panel
   exists. Settings sync between devices is not expected.

Record on [#34](https://github.com/yasingedik/cleanedin/issues/34) for each
test: model, physical or simulated, exact OS and Safari versions, source SHA,
date, site mode (mobile/desktop), steps passed, skipped or failed, and any
recovery. Mark missing post types unverified. Never attach a settings export.

## Observed layouts

Inspect a failing card locally with Safari Web Inspector. Recreate only the
minimum feed root, card boundary, semantic attributes and relevant nesting
in a new test under tests/fixtures. Use invented text, links and activity IDs;
omit personal data, tracking values, media, cookies and scripts. Record the
device and site mode, never raw HTML or screenshots. Include a negative
control (comment, recommendation or adjacent card). Test the existing
adapter first. Add a DOM variant in src/sites/linkedin only if needed,
selected by markup, not browser identity.
