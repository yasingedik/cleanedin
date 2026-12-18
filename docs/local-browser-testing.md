# Local Browser Testing (Chrome, Edge, Firefox and Safari)

For Safari see [macOS](../distribution/safari/README.md) or [iPhone and iPad](../distribution/safari/mobile.md).

This guide shows how to run CleanedIn in your own browser using an unpacked extension.

## 1. Build the extension

From the project root:

```bash
npm ci
npm run build
```

WXT generates the Chromium MV3 manifest and extension in `dist/`.
The root `manifest.json` supplies shared metadata. Run `npm run test:build`
to check the generated files before loading them.

## 2. Load unpacked extension

### Chrome

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked**.
4. Select the `dist/` folder in this repo.

### Edge

1. Open `edge://extensions`.
2. Enable **Developer mode** (left panel).
3. Click **Load unpacked**.
4. Select the `dist/` folder in this repo.

## 3. Verify it is active

1. Pin the extension from the browser toolbar.
2. Open the CleanedIn popup.
3. Toggle a category setting (for example, Ads).
4. Open `https://www.linkedin.com/feed/` and confirm behavior changes.

## 4. Fast iteration workflow while developing

If you change code:

1. Rebuild:

```bash
npm run build
```

2. In `chrome://extensions` or `edge://extensions`, click the extension **Reload** button.
3. Reload the LinkedIn tab.

Optional watch mode:

```bash
npm run dev
```

Load `.output/chrome-mv3-dev/` manually while the WXT server runs. This
development build includes reload support and differs from production.
Use `npm run build` and load `dist/` for acceptance tests.

## 5. Debugging tips

- Content script logs:
  - Open LinkedIn tab DevTools (`F12`) and check **Console**.
- Service worker logs:
  - On the extensions page, open the extension details and inspect the service worker.
- Popup debugging:
  - Right-click inside the popup and choose **Inspect**.

## 6. Common issues

- Extension not updating:
  - Re-run `npm run build`, then click **Reload** in extensions page.
- Popup changes saved but feed unchanged:
  - Refresh the LinkedIn feed tab after reloading extension.
- Extension not loading:
  - Ensure you selected `dist/` (not project root).

## Chrome and Edge 128

The desktop minimum jobs verify the candidate record, unpack the Chrome or Edge
ZIP unchanged and run the existing startup and navigation tests. Each test
uses a fresh profile. Playwright fulfills LinkedIn requests from the fixture
and the browser proxy rejects other external traffic. Use these old browsers
only on disposable test runners.

To repeat a job in a clean Linux checkout after `npm ci` and `npm run ai:check`,
point `CLEANEDIN_BROWSER_BINARY` to the exact executable from
[setup-linux.sh](../tests/browser/chromium/setup-linux.sh) and run
`xvfb-run --auto-servernum node tests/browser/chromium/minimum.mjs chrome`
or replace `chrome` with `edge`. The CI installer extracts vendor archives
after SHA-256 verification and never installs a system package. Use a fresh
checkout if the current revision differs from the one in the bundle.

Chrome for Testing 128.0.6613.137 and Edge 128.0.2739.42 exercise unpacked
extensions. For Chrome for Testing 159.0.8154.112 or Edge 159.0.4402.55,
use the corresponding binary and pass `chrome-159` or `edge-159`. Both jobs
also run the unpacked upgrade twice. The checkout needs the pinned 0.1.12
commit in its Git history. Check that the old popup downloads a backup and
the new popup restores filters after restart. The export must omit the
panel position, and local storage must retain it. Record signed updates
and live results separately.

## Firefox desktop MV3 candidate

For optional local store validation, run
`addons-linter --output json .output/cleanedin-firefox.zip` after building.
Version 10.18.0 reported two minimum version warnings for
`data_collection_permissions`. [Mozilla's declaration](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/)
applies from desktop 140 and Android 142. Keep the explicit declaration of
no collection for new submissions. Check actual desktop 128 behavior in
the install job. Android is outside this release.

Target Firefox 128 and later on desktop. The floor is a compatibility target;
check the PR for the exact tested version. Current stable, ESR and minimum
version validation are distinct. Firefox Android and iOS are outside this target.

1. Use Node 24 and run `npm ci`, `npm run build:firefox` and
   `npm run test:build:firefox`. Use `.output/cleanedin-firefox.zip` or
   `.output/firefox-mv3/manifest.json`, never Chromium's dist directory.
2. In a test profile open `about:debugging#/runtime/this-firefox`, select
   **Load Temporary Add-on** and choose the zip. Confirm the ID
   `cleanedin@yasingedik.github.io`. Allow access to www.linkedin.com in
   the extension permissions if needed. Reload existing tabs after install.
   The temporary install ends on browser exit. This is not a signed release.
3. For automation use current desktop Firefox, geckodriver 0.37.1 with
   --allow-system-access, and OpenSSL on PATH (CI: ubuntu-24.04).
   With Firefox 162.0.1, geckodriver 0.36.0 failed to enter the browser context.
   Run `npm run test:firefox` after building. This uses a fresh headless
   profile, a loopback fixture proxy and an ephemeral test certificate.
   The driver installs the unmodified archive and uses privileged Firefox
   automation to locate the popup, stop/check the event page, pin and open
   the toolbar action and restore fixture access in the test profile. The
   popup document opens in a tab. The embedded frame runs inside the feed.
   Neither a real account nor a live LinkedIn connection is used.
4. The backup test uses the popup file input with WebDriver and clicks Export.
   It downloads a real JSON backup to a fresh temporary directory, changes
   a video rule and a local keyword filter, and imports the saved file.
   It checks the reopened popup and reloaded feed after restoration and after
   rejecting a newer schema. This tests the file input, not the native picker.
   Temporary files are removed after Firefox exits. Only the outcomes and
   browser/archive metadata go to `.output/firefox-evidence.json`.
5. The test opens the actual toolbar panel and edits its video rule via
   the popup view. It checks the feed and saved value, revokes LinkedIn access
   with the permissions API, reloads to verify no injection and restores only
   the original origin. A second reload must show one panel and the saved filters.
6. The driver closes the popup tab, checks the restored filters on the feed,
   returns to Jobs and verifies that hidden posts are visible and the panel
   and badges are gone. Extension script errors and timeout warnings through
   shutdown fail the test, even if earlier assertions passed.

CI exercises three Mozilla Linux builds against the same candidate ZIP.
The minimum is 128.0. ESR and stable resolve separately from Mozilla product
details on each run. Each job verifies the downloaded archive against Mozilla's
SHA512SUMS and passes its absolute path to geckodriver. The runtime version must
match the selected release. To repeat a run with an existing Firefox binary,
set FIREFOX_BINARY to its absolute path before running `npm run test:firefox`.
Use a disposable, isolated test environment for the old browser.

The three reports in the candidate's `firefox-evidence.json` are keyed by
`minimum`, `esr` and `stable`. Compare each release, runtime version and ZIP
digest. These checks cover a temporary install and event page restart. Browser
restart with a signed add-on, native consent UI and live use still need manual tests.

### Live acceptance record for #32 (pending)

Use the same tested archive in a current, signed-in Firefox desktop test profile.
Open the toolbar popup itself, confirm the controls load and record initial
settings. Visit Jobs, navigate to the home feed and scroll for new posts.
Check a promoted card is hidden, use Show once and verify it returns. Toggle
an applicable category in the popup and confirm the panel and posts update.
Reverse it in the panel. Leave and return, reload and verify the saved choice.
Restore the original settings. Record under #32: date, OS, Firefox version,
commit, archive SHA256, site permission, results for each step and any missing
post type as unverified. Do not attach feed contents, names or cookies.
