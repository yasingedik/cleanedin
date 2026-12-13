# Task: #24 Serialize settings patches

## Source and scope

[Issue #24](https://github.com/yasingedik/cleanedin/issues/24) follows #23, merged
in #47. Branch `refactor/24-settings-writer` starts at `develop/modular-extension`
(`04b96207ded98d0df087a01d914c397c11553607`). No schema, permissions, filtering
or panel geometry changes.

## Acceptance plan

| Criterion | Owning change | Observable check | Result |
| --- | --- | --- | --- |
| Independent fields and category keys survive concurrent edits | Popup patches and background queue | Separate popup and embedded documents plus interleaved repository writes | Focused tests passed; installed evidence on PR |
| Same-key conflicts follow a deterministic policy | Repository and architecture | Queued writes, external updates and replay | Focused tests passed; installed evidence on PR |
| Worker restart preserves settings and feed | Synchronous listener registration, durable reads | Stop the worker, add a post, save again without navigating | See installed CI on PR |
| Rejected writes never display Saved | Acknowledgment and popup | Failed storage call, lost reply and retry | Focused tests passed; installed evidence on PR |
| Untrusted or malformed commands cannot set arbitrary keys; no calls per post | Sender checks, strict validation, cached content settings | Invalid commands, suspended worker | Focused tests passed; installed evidence on PR |

## Baseline and decisions

Both documents currently save the entire form and ignore notifications for
1.5 seconds. Send absolute assignments only for edited fields. The worker
serializes installation, imports and edits. The feed keeps its existing
storage watch and filters locally.

## Validation and handoff

Node 24.24.0. Clean baseline, context and doctor passed. Installed Chromium
requires hosted CI here. All 22 tests passed in
`npx vitest run tests/unit/settings tests/unit/platform`. See the PR for the
final revision, full checks and installed evidence. See
[conflict policy](../../architecture.md#settings-writes-and-conflicts) for
retry semantics and cross-device limits.
