# Task: [#32 Firefox](https://github.com/yasingedik/cleanedin/issues/32) backup and restore

Follow the [#35 release matrix](../../release-checklist.md#required-matrix).
Prerequisites: Firefox #57, candidate pipeline #60 and hardening #63 merged.
Base develop/modular-extension at 32b8eec805bfc0bd274edc4a06d3276c848af2e0;
branch test/32-firefox-backup-restore. Use the actual unsigned candidate ZIP,
a disposable Firefox profile and a synthetic feed. No live or signed testing.

| Criterion | Boundary | Evidence |
| --- | --- | --- |
| Install, background and common smoke | Existing geckodriver suite | Retain route, Show once, event page wake and persistence checks |
| Restore private and shared settings | Popup download, file input, writer and feed | Change two filters, restore the downloaded file and check both after reload |
| Preserve settings on bad import | Popup and durable state | Reject an unsupported schema with a valid edit, reload and check controls and feed |
| Distinguish installed evidence | Firefox report and final candidate | Require backup result and tested ZIP digest; no exported settings in artifacts |
| Current LinkedIn markup | Authenticated desktop session | Pending; leave #32 and #35 open |

## Baseline and validation

The merged Firefox test ended after reloading an edited category. It never
used the backup file. Chromium checks cannot establish Firefox download and
import behavior. Node 24 context and doctor passed locally. Use the PR for
quick/full results, Firefox version and digest. No local geckodriver or Firefox.
Keep all temporary files outside the repository and remove them on exit.
