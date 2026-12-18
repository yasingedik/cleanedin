# Task #35 Restore a real 0.1.12 backup after upgrade

## Source and scope

[Issue #35](https://github.com/yasingedik/cleanedin/issues/35) on
develop/modular-extension at 265bca8d88d41e2805f9ce7504211844dd8e62ff, following
merged #66, #67 and #68. Branch test/35-legacy-backup-upgrade.
The unpacked upgrade already checks saved preferences across restart.
Exercise a real legacy export, restore it in the new UI and verify the
recovered file, filtering and panel layout. Keep store installs and live sites out of this test.

## Acceptance plan

- A single source revision maps to all artifacts with checksums and build metadata.
- All automated suites run, including tests/security.
- Firefox and Safari integration evidence is attached and distinguished from generic webpage tests.
- Existing Chrome/Edge store identity and settings survive upgrade.
- No credentials are included in artifacts; distribution instructions and rollback plan are complete.

The candidate jobs cover hashes, security, rollback documentation and
separate installed Firefox and Apple evidence. Extend the Chromium, Chrome
for Testing and Edge upgrade job to cover private lists, age, legacy page
geometry and restoration. Never export a real profile. Keep signed identity
and enabled Safari checks pending.

## Validation and handoff

Use Node 24 and npm run ai:check. The CI full harness runs the installed
Chromium case and the desktop matrix repeats it on both 159 builds. Check
the PR job results before merging. Local addons-linter 10.18.0 on the
merged Firefox ZIP found zero errors and two minimum version warnings
for the data collection declaration. See the browser guide for context.
