# Reproduce packages and repeat desktop upgrades

## Source and scope

From develop/modular-extension at 48ca06895bd7ab19a6d49555f9251064ad3aca12 (merged #65), branch ci/35-release-reliability. Preserve the existing minimum matrix and add newer desktop builds. No store login or release.

## Acceptance plan

### [Issue #35](https://github.com/yasingedik/cleanedin/issues/35)

- A single source revision maps to all artifacts with checksums and build metadata.
- All automated suites run, including tests/security.
- Firefox and Safari integration evidence is attached and distinguished from generic webpage tests.
- Existing Chrome/Edge store identity and settings survive upgrade.
- No credentials are included in artifacts; distribution instructions and rollback plan are complete.

The full suite, Firefox and native Apple jobs remain required. Compare all four ZIPs and build metadata on another runner. For each newer desktop browser require two separate unpacked upgrades with restart and storage checks. Follow the release checklist for signed store identity, rollback and manual evidence.

## Validation and handoff

The Node 24 quick profile passed. [Initial CI](https://github.com/yasingedik/cleanedin/actions/runs/50225907694) matched all four ZIPs on a second runner. Both 128 tests passed before a wildcard missed their reports. Both newer browsers timed out. Use the exact report output, omit the Playwright flag disabling extensions on the CDP installs and check the candidate writer by ID with a bounded wait. [Desktop verification](https://github.com/yasingedik/cleanedin/actions/runs/50226653239) passed all four versions and two upgrades per 159 browser. A parallel push check missed the embedded panel save confirmation during concurrent clicks. Use keyboard activation in the panel while the popup changes feed layout. Keep both acknowledgements and repeat the scenario five times in fresh profiles without retries. No signed store install or promotion is covered. See the PR checks against develop/modular-extension for full results. Keep the issues open until all manual gates have evidence.
