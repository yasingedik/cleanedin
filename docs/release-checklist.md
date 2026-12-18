# Browser release checklist

Use the [release contract](modular-release.md#completion-and-release-gates).
An integration PR can validate packaging. It never authorizes publication.
Keep #35 open until the upgrade and device evidence is recorded. #36 owns the
version decision, final merge and store submissions.

## Reproduce and review

1. Start from a clean checkout of the exact revision with Node 24 and `npm ci`.
   Run `npm run ai:check` to build four web ZIPs and candidate.json in
   `.output/candidate/`. This local preview is not a release. Do not run
   `package:candidate` alone against stale outputs. Compare SHA-256 using
   the same Node, zlib and locked dependencies. Web entries have sorted names
   and fixed timestamps. Apple toolchain output and run metadata may differ.
2. CI runs the [full harness](ai/README.md) including security, audit, the
   performance workload and installed Chromium against copies of the packaged
   dist. Chrome and Edge ZIPs must match byte for byte. The two
   [desktop minimum jobs](local-browser-testing.md#chrome-and-edge-128) run
   startup and navigation against the unpacked archives. Verify the browser,
   source and digest in chrome-minimum.json and edge-minimum.json.
   For Chrome for Testing 159 and Edge 159 inspect chrome-159.json and
   edge-159.json too. Each runs two unpacked 0.1.12 upgrades in disposable
   profiles with the same ZIP. Verify the restart and legacy backup checks
   in the job log. Keep signed upgrades pending.
   Refresh the pinned builds, hashes and matrix together when updating coverage.
   The reproduce job requires matching ZIP bytes and candidate metadata
   from a second clean checkout and dependency install.
   Firefox 128.0, ESR and stable each install the
   same checked unsigned ZIP on a synthetic feed. Both Apple jobs unpack the same
   Safari web ZIP and check embedded resources. No store credentials are used.
3. Use **candidate-<commit>-<attempt>** from the successful run (30 days).
   Download and extract the Actions wrapper. Compare `shasum -a 256 candidate.json`
   with the candidate job summary. In that directory verify all files with
   `jq -r '.sha256 | to_entries[] | "\(.value)  \(.key)"' candidate.json | shasum -a 256 -c -`.
   Inspect the version, source SHA (PRs use the test merge), lock hash, run,
   attempt, listings, full.json, performance.json and seven platform reports.
   Reject missing/extra files, changed hashes, secrets or private data. Archive
   the reviewed bundle and digest before expiry. Rerun **all jobs** together;
   never combine attempts or relabel a different commit.
4. Web files are `cleanedin-<chrome|edge|firefox|safari>-vX.Y.Z.zip`. The
   safari-macos-development and safari-ios-simulator ZIPs are ad hoc test hosts,
   not App Store uploads. Use the corresponding evidence JSON for Xcode, OS,
   signing and registration/launch details. Neither proves enabled Safari.

## Offline review artifacts

Run `npm run preview:release` after a clean quick check for the same commit.
It checks the existing four inputs, listing IDs, digests, lockfile and versions.
It extracts the matching `## [Unreleased] X.Y.Z candidate` or `## [X.Y.Z]`
section from CHANGELOG.md. A tag run must match vX.Y.Z. CI adds
`--complete` to check the final evidence and both native archives. Review
`release-preview-<commit>-<attempt>` (notes and SHA256SUMS) separately from
the candidate. Verify the trusted summary digest first, then from the extracted
candidate directory use `shasum -a 256 -c ../review/SHA256SUMS`.

Run `npm run preview:store` after building Chromium (under Xvfb on Linux).
The full browser suite also captures two 1280×800 PNGs in
`.output/store-preview/` and CI uploads `store-preview-<commit>-<attempt>`.
Inspect the actual panel, ads, suggested filter and Show once on a fictional
feed. These are draft images, not proof of live compatibility. Both preview
commands work without publisher credentials and do not create tags or uploads.

## Required matrix

Record the candidate digest, date, tester, OS, browser version, installation
source, device, site mode, pass/fail/blocked and evidence link for **each**
cell on #35. Repeat on the final tag for #36. Test floors with sanitized
fixtures and current stable with signed-in LinkedIn. These are targets, not
claims of verified support. No mobile Chrome, Firefox or native LinkedIn app.

| Target | Automated evidence per run | Still required |
| --- | --- | --- |
| Chrome 128 and current | Chrome for Testing 128 and 159 startup and navigation, 159 unpacked upgrades and legacy backup restore, Chromium worker restart | Branded builds, current store upgrade, live site |
| Edge 128 and current | Edge 128 and 159 startup and navigation, 159 unpacked upgrades and legacy backup restore | Current store upgrade, live site |
| Firefox 128, current ESR and stable | Three temporary installs, toolbar edit, access recovery, event page wake, saved change, downloaded backup restore and invalid import rejection | [Firefox checks](local-browser-testing.md#firefox-desktop-mv3-candidate), signed install/update and live site |
| Safari 18 on macOS 15 and current | Xcode host and PluginKit registration | [Enable and test](../distribution/safari/README.md), signed install/update and live site |
| Safari iOS 18 and current | iPhone simulator install and launch | [Mobile checks](../distribution/safari/mobile.md), enabled device, rotation, resume, site access and live site |
| Safari iPadOS 18 and current | iPad simulator install and launch | Same checks on iPad, split view and keyboard |

- Run [browser smoke checks](local-browser-testing.md) on each: deny/grant/revoke
  access, navigate Jobs to Feed and back, filter ads and ordinary posts, Show
  once, reload, edit from both controls, restart, export/import and restore.
  Separate browser API failures from observed DOM differences. Attach only
  sanitized fixtures and test outcomes, never private settings or feed captures.
- On **both** existing [store products](modular-release.md#existing-distribution-identity),
  record the installed version and ID, seed synthetic filters, lists, age,
  panel and section preferences, and keep a private backup. Upgrade in place
  through the same signed channel without uninstalling. Compare ID, permissions,
  stored values, visible decisions and backup round trip before and after restart.
  The installed Chromium test rebuilds the pinned 0.1.12 source and replaces
  its unpacked files in the same profile. It imports a real 0.1.12 backup
  after restart and verifies filtering, saved values, the new export and
  migrated geometry. Store signing and identity still require separate checks.
  For a new listing record first
  install separately and test update with two signed builds when available.
- Schema 6 and legacy keys are retained. Migration writes replacements before
  removing old data. Private lists and geometry remain local; other preferences
  use sync if available, local otherwise. A failed sync write is an error.
  Imports exclude panel geometry; a backup is not a full profile restore.
- [Baseline](baselines/issue20/README.md) vs #35 local component medians (ms):
  growth 25/50/100: 72.834/92.049/205.856 vs 76.632/92.035/205.200;
  four settings passes: 1111.713 vs 16.000 (400 evaluations, zero reads);
  mutation burst: 128.751 vs 34.818 (ten reads). Different hosts and workload
  internals, no browser speed claim. Review the candidate counters and measure
  scrolling, startup, long tasks and memory on devices before signoff.

## Authorized distribution only

1. Finish the matrix, review notes, store descriptions and legal links
   ([privacy](https://cleanedin.yasingedik.com/privacy-policy.html),
   [terms](https://cleanedin.yasingedik.com/terms-of-service.html)). Confirm
   site deployment for legal changes. After approval and final merge use
   the **release-version** workflow on main with the reviewed version and full
   main SHA. It requires RELEASE_TOKEN and only pushes a new tag for that
   exact commit. Do not use the local npm release scripts: they bump versions.
   Keep main at that commit until promotion. Never tag an issue branch.
2. A vX.Y.Z tag runs store-packages, which calls CI for that exact main
   commit. Repeat review and record the final digest and matrix. A manual
   store-packages rehearsal or branch run is not a publication source.
3. After explicit approval, dispatch publish-chrome and publish-edge separately
   on main with the successful tag's store_run_id and reviewed manifest_sha256
   (candidate.json, lowercase hex). Both verify the source, attempt and hashes
   before upload. **dry_run uploads a draft**; it only skips submission.
   Check Chrome item bkehbcmkfalhkfofndlcnpnjdefdgjjp. Independently match the
   configured Partner Center product GUID to Edge ghahgjdkejpbbdomfmbbikcdejlpnomf;
   the public ID cannot replace the GUID. Do not create replacement products.
4. Submit the verified unsigned Firefox ZIP for signing under
   cleanedin@yasingedik.github.io with the matching source and build instructions.
   For Apple use the reviewed Safari web input with the [Xcode process](../distribution/safari/README.md)
   and reserved distribution IDs. Use private signing outside CI. Verify
   embedded hashes, record signed archive hashes and repeat installed checks
   on signed builds. Never submit simulator or ad hoc hosts. Track pending
   reviews and actual availability per listing on #36 and #18.

## Stop and rollback

Stop remaining submissions, pause rollout or withdraw drafts where available,
and record affected versions, digests and failure. Keep the working installation
and private backup; disable filtering or revoke access for immediate relief.
Do not clear storage or uninstall. Revert the offending change on a reviewed
branch, check compatibility with already migrated data, then ship a higher
version through the same listings and full gates. Verify recovery by upgrading
from both the affected and last good versions. Never move a tag or reuse an
old ZIP under a new version.
