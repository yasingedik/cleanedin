# Task: [#35 Browser release candidates](https://github.com/yasingedik/cleanedin/issues/35)

Base develop/modular-extension at dc301e44e9ed2e8a999dd9bbbaf1da11f41e1009,
[PR #59](https://github.com/yasingedik/cleanedin/pull/59) merged for #34.
Branch feat/35-release-candidates. #32 to #34 still need live validation.
Scope: distribution and CI only. No version bump, signing, tags or submissions.

| Criterion | Change and observable evidence | Status |
| --- | --- | --- |
| Single revision, metadata and checksums | Build web inputs once; bind native evidence and all archives to HEAD; reject tampering | Local checks passed, CI evidence on PR |
| All suites including security | Full harness and candidate tests | Pending CI |
| Firefox and Safari integration evidence | Install actual ZIP, PluginKit registration, simulator launches, separate live matrix | Interactive pending |
| Chrome/Edge identity and settings survive upgrade | Check public IDs, manifest and migration tests; same-listing upgrades | Store upgrades pending |
| Credential-free packages, distribution and rollback | Allowlisted assets, no store secrets in CI; operator checklist | Local checks passed, CI evidence on PR |

Node 24.24.0, clean starting tree, context and doctor passed. Linux lacks
installed Playwright Chromium and Xcode. Old tag job rebuilt only dist and
publish jobs trusted a glob from an arbitrary run. WXT Firefox ZIP matched
sorted zero-zip level 9 output byte for byte. Keep browser logic untouched.

Local quick checks passed including security, reproducibility and rejection
tests. All 11 files per web ZIP matched their build. Component measurements,
distribution procedure and remaining platform checks are in the
[release checklist](../../release-checklist.md). See PR to develop/modular-extension
for tested commit, full results and remaining manual gates. Use the matrix
on the exact candidate before publication. Do not close #35 on CI alone.
