# Prepare store review material for the candidate

## Source and scope

From develop/modular-extension at 48ca06895bd7ab19a6d49555f9251064ad3aca12 (merged #65), branch build/36-review-materials. Prepare drafts for #36 and #18. Preserve the integration version, store IDs and publishing controls.

## Acceptance plan

### [Issue #36](https://github.com/yasingedik/cleanedin/issues/36)

- All prerequisite issues are complete with acceptance evidence.
- Existing Chrome/Edge users can upgrade without losing preferences or extension identity.
- The release is available through each declared browser distribution channel; pending store review remains visible and keeps this issue open.
- Current docs accurately describe desktop/mobile support, permissions, sync limitations and import/export.
- The parent tracker links the shipped version and all validation/distribution evidence.

Verify the complete candidate, make separate listing and privacy drafts, rebuild Firefox from the reviewer archive, record hashes and list outstanding checks. The parent remains open for platform evidence, signed upgrade, release authorization and confirmed public availability.

## Validation and handoff

Use Node 24 with npm run ai:check, npm run preview:release and the reviewer rebuild in distribution/store-listings.md. The full workflow adds native and installed results. Validate again at the final revision before submitting anything. See the PR checks against develop/modular-extension for full results. Keep the issues open until all manual gates have evidence.
