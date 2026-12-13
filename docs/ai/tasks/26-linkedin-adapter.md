# Task: #26 LinkedIn observations and semantics

## Source and scope

[Issue #26](https://github.com/yasingedik/cleanedin/issues/26) follows #25,
merged in #49. Branch `refactor/26-linkedin-observations` from
`develop/modular-extension` at `c7e54bec3fc1cbe9590e72dacdc8beb930753668`.
Keep effects, route lifecycle, invalidation and uncertainty policy in #27–30.

## Acceptance evidence

| Criterion | Owner | Verification | Result |
| --- | --- | --- | --- |
| No DOM queries in semantic rules | features/linkedin | ES-only compilation and Node tests | Node semantics and decisions pass (15 tests) |
| Structure, not browser brand, selects markup | sites/linkedin | Feed and rail fallback fixtures and inspection | No browser switches; adapter fixtures cover named feed roots and invalid rail |
| Preserve intended decisions | classification and scoped extraction | #20 baseline, misleading prose, comments and quotes | Baseline now checks parent and quoted post independently |
| Label evidence and unknowns | typed classification | Known, partial, unclassified and unsupported inputs | All 17 category fixtures assert evidence; partial and unknown cases in Node |
| Selector, identity and mount ownership | DOM adapter | Positive and negative fixtures including weak identities | Adapter fixtures check owned signals, strong and weak identities, layout and fallbacks |

## Baseline and decisions

The #20 baseline explicitly assigns two leaks to #26: comments and nested
quoted posts were treated as part of the parent. Remove those signals while
retaining the post's own commentary for keyword and name filters. Keep the
outer render root and inner feature root separate. Preserve priority and settings.
See [baseline gaps](../../baselines/issue20/README.md).

## Validation and handoff

Node 24.24.0. Run `npm run test:core` for the DOM-free contract,
`npm run ai:check` for the quick profile including fixtures and the build, and
`npm run ai:check -- --full` in hosted CI for performance and installed Chromium.
See the PR for the exact revision and reports. [Architecture](../../architecture.md#filtering-contract)
describes the data boundary. #27 can consume the existing handles without
passing them into the semantic layer.
