# Task: #22 Browser platform contracts

## Source and scope

- [Issue #22](https://github.com/yasingedik/cleanedin/issues/22) follows
  [merged PR #44](https://github.com/yasingedik/cleanedin/pull/44).
- Branch `refactor/22-browser-platform` from `develop/modular-extension`
  at `5b39b26f151b5758568f13cd31c76280b6fd9beb`.
- Inject the same WXT adapter into each extension context. Keep schema,
  filter policy, permissions and browser selection out of the adapter.

## Acceptance plan

| Criterion | Change | Observable check |
| --- | --- | --- |
| Confine browser globals and imports | Platform adapter and entrypoints | Lint plus negative boundary examples |
| Durable local without sync | Optional sync port | Recreate settings client over the same storage |
| Missing APIs and rejected operations | Propagate errors, report failed popup saves | Inject missing methods and rejected reads/writes |
| Unsubscribe and disposal | Return per-listener cleanup | Trigger events before and after repeated disposal |
| Same selectors and permissions | Preserve site and manifest | Generated build checks and installed Chromium |

## Baseline and decisions

The base used an implicit memory store when either local or sync was missing.
Chrome callbacks, asset lookup and install registration were coupled to product
code. Keep existing section and geometry keys until the #23 migration. Typed
settings commands and concurrent writer policy belong to #24.

## Implementation steps

- [x] Add platform contracts and a WXT implementation.
- [x] Wire storage, lifecycle and UI dependencies at entrypoints.
- [ ] Verify contracts, boundary, baseline behavior and built extension.

## Validation and handoff

Node 24.24.0: `npm run ai:context` and `npm run ai:doctor` confirmed the
merged base. Nine focused tests passed in `npx vitest run tests/unit/platform`,
including a real popup DOM save failure and retry with the injected WXT fake.
An ESLint probe rejected global access, type references and static/dynamic
adapter and WXT imports. Local Chromium is unavailable; installed tests run
in CI. Use the PR to `develop/modular-extension` for exact CI revision and evidence.
