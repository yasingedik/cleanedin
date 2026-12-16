# Task: [#36 Modular release](https://github.com/yasingedik/cleanedin/issues/36)

[PR #60](https://github.com/yasingedik/cleanedin/pull/60) for #35 merged into
develop/modular-extension at ec5f44bfb6a84a4a83d297ae5cacd8ea63d4f4be.
Branch release/36-candidate-0.2.0. This PR prepares the candidate only.
No merge to main, tag, signing, submission or publication.

| Acceptance | Observable check | Status |
| --- | --- | --- |
| Prerequisites have evidence | Reviewed PRs and #32 through #35 matrix | Live and upgrade checks pending |
| Existing Chrome/Edge identity and preferences | 0.1.12 unpacked Chromium upgrade, then both signed store updates | Signed updates blocked |
| Available on each declared channel | Installed version and public listing per browser | No submissions |
| Accurate help and store descriptions | Compare README, architecture, listings and changelog to generated manifests and settings | Review with PR |
| Parent links shipped version and evidence | #18 links candidate first, then final SHA and receipts | Shipped evidence pending |

Node 24.24.0, clean base, context and doctor passed. Use 0.2.0 for the
expanded platform scope after v0.1.12. No existing v0.2.0 ref at preparation.
The previous release command would try to increment an already prepared version.
Keep release tagging separate from the candidate and bind it to approved main.

Run the quick harness locally, full harness and Apple/Firefox jobs in CI.
See the PR for exact evidence. Follow the [matrix](../../release-checklist.md)
on the reviewed candidate. Without enabled Safari, signed-in LinkedIn and
signed store upgrades, hold the final integration PR. Keep #18 and #36 open
through external review and verified availability.

Main advanced separately to 6683d3ee8f3dd5ceb38a065e25f0bd03e2972f4d.
Carry forward its dependency fixes, minimatch override and full audit.
The initial unpacked test against 0.1.11 retained data but failed to apply
a new edit. Use a separate classic worker URL and require save acknowledgement,
stored value and feed effects against v0.1.12 (same previous runtime source).
