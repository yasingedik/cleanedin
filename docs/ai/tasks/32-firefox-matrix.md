# Installed Firefox version matrix

[Firefox #32](https://github.com/yasingedik/cleanedin/issues/32) and the Firefox portion of
[release checks #35](https://github.com/yasingedik/cleanedin/issues/35).
Start from develop/modular-extension at 32b8eec after #57, #60, #61 and #63.
Work on test/32-firefox-matrix. No live account, signing, tags or store uploads.

## Acceptance plan

| Criterion | Check | Evidence |
| --- | --- | --- |
| Add-on installation and background startup | Install the same MV3 ZIP in Firefox 128.0, current ESR and stable, check ID and save | CI Firefox jobs |
| Storage, messaging, propagation, restarts, popup and injection | Verify both surfaces, stop and wake the event page and reload | Installed smoke on each version |
| Navigation, filtering, Show once and saved choices | Run shared synthetic feed cases | Installed smoke on each version |
| Current LinkedIn markup | Signed-in manual test | Pending |
| Actual installed Firefox evidence | Require matching versions and archive digest before assembling the candidate | Candidate checks and CI reports |

## Baseline and decisions

The previous job exercised only the runner's default Firefox. Keep the actual driver,
fixture isolation and failure checks. Resolve the two npm conflicts with main at
4e1b998 (#64) while retaining the modular tools, candidate version and Vite 8.4.4.

## Validation and handoff

Incorporate the existing backup branch at e82b57f. Require a downloaded backup
round trip and preservation after an invalid import on each version. See
[backup scenarios](32-firefox-backup.md). No profile or backup files in evidence.

On 60aa1d7 the ESR and stable drivers could report extension script timeouts
when Firefox quit with the popup tab selected. Reproduced with geckodriver
0.37.1 on Linux. Close the popup tab, check the restored feed, then navigate
to Jobs and verify cleanup before ending the session. Fail on extension
timeouts through driver shutdown. No change to the extension or permissions.

Node 24.24.0 context, doctor and all 17 quick checks passed on 60aa1d7. See [PR #65](https://github.com/yasingedik/cleanedin/pull/65)
for the final source, CI runs and version results against develop/modular-extension.
Keep the live matrix, enabled Safari, signed upgrades and distribution open.

## Desktop minimum checks for [#35](https://github.com/yasingedik/cleanedin/issues/35)

Use the same candidate workflow to test Chrome for Testing 128 and Edge 128.
The local runner denied Chromium's startup socket before extension loading.
Run the two production-manifest suites on Ubuntu with no site access and
check that the actual browser, revision and ZIP hash match before bundling
each report. Reject a failed, mislabeled or stale report in candidate tests.
See the [reproduction steps](../../local-browser-testing.md#chrome-and-edge-128).
The signed Chrome and Edge update checks still require their store channels.

## Upgrade baseline

The [PR test on bcb33e0](https://github.com/yasingedik/cleanedin/actions/runs/50188940294/job/154780944735)
showed Show instead of Hide after replacing 0.1.12. The branch run passed.
The old test checked video before later full-form saves and did not verify
the final input to the upgrade. The failure alone cannot distinguish a stale
seed from lost data. Check both initial stores before editing, confirm all
seeded rules together and reopen the old popup before replacing files.
Compare storage immediately after replacement as well as after hydration.
Keep the original identity, filtering, save and restart expectations.
