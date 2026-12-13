# Task: #23 Settings repository and user data preservation

## Source and scope

- [Issue #23](https://github.com/yasingedik/cleanedin/issues/23), prerequisite #22 closed after merged PR #45.
- Base: develop/modular-extension at ae0ad19a1d224cd4fd7b5e4933c035419001e88e; branch refactor/23-durable-settings.
- Preserve schema 6 and storage keys. Keep old shared module exports for compatibility.
- Background-owned validated patches and cross-context concurrent writes remain #24; route lifecycle remains #28.

## Acceptance plan

| Criterion | Owning change | Observable check | Result |
| --- | --- | --- | --- |
| Existing categories, lists, relationships, age and UI retained | schema/repository, panel preferences | schema 6 and legacy fixtures, geometry migration | Focused tests passed |
| Idempotent migration and durable replacement before removal | repository initialization, panel preferences | interrupted migration/retry and repeat initialization | Focused tests passed |
| Persistence after popup, tab and browser closure | repository and extension local | installed extension restart test | See PR CI |
| Invalid import leaves current settings untouched | import-export validation before writes | invalid JSON and invalid shapes, round trip | Unit passed; see PR for UI |
| Startup change race, no-sync, private lists | watch revision loop, explicit capability choice | injected interleaved reads and existing platform tests | Focused tests passed |

## Decisions

Common settings use sync when present; private settings always use local.
Local-only hosts use one local area with disjoint keys. Failures never select
a different storage source. Imports accept partial and legacy settings,
normalize list contents as before, reject malformed known fields and future
schema versions before writing, ignore unknown keys, and never import UI
geometry or arbitrary storage keys. Sync and local writes cannot be atomic
across browser storage areas; a valid import with a storage failure reports
failure, not success. Issue #24 handles concurrent writes. Section state
remains in extension-origin localStorage. Panel geometry is sanitized,
migrated to extension local, and cached for the existing synchronous renderer;
writes are queued and errors reported. The old page key is not deleted (rollback
compatibility). Concurrent first loads check the durable marker again before
writing; WebExtension storage has no compare-and-swap.

## Validation and handoff

Reuses the unmerged commits from [PR #46](https://github.com/yasingedik/cleanedin/pull/46).
Reproduced its failed panel test at `1a149e5`: a requested missing key may be
returned with an undefined value. Test the value, and check persisted keys in
the complete storage area. Only initialize geometry when mounting a panel.
The focused run (`npx vitest run tests/unit/settings tests/unit/platform`)
passed all 18 cases. Partial action maps and age changes preserve sibling
settings, and initialization skips writes for reordered maps. Newer schemas
are rejected before migration. The installed restart test changes the page
key between launches to verify that extension local is authoritative.
See the replacement PR for the final tested revision and installed evidence.
