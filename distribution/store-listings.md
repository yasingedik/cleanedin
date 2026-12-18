# Store copy for 0.2.0

Draft for review. Use the shared description with the relevant browser
paragraph only after the [release checks](../docs/release-checklist.md).
Keep the [existing Chrome and Edge listings](../docs/modular-release.md#existing-distribution-identity).
Record actual listing URLs and version availability on #36.

**Name:** CleanedIn Feed Filter

**Short description:** Choose which LinkedIn feed posts to hide by category,
keyword, name, connection, profile type or age.

## Shared description

Start with promoted posts hidden. Choose other posts to hide, such as
reposts, suggested posts, videos or polls. Keep posts that mention any of
your chosen keywords, or hide posts containing terms you want to avoid.
A name can match a mention as well as the person posting.

Open the settings in your toolbar or on the feed. A hidden post can show a
badge explaining why it was hidden. Select Show once to read that post
without changing your rules. Turn filtering off to see the feed again.

CleanedIn needs access to www.linkedin.com to follow navigation into your
home feed. It filters posts already on the page. It does not change your
LinkedIn account or send your feed to the developer. Storage saves your rules.
Export and import settings as a JSON file. Keep the file private because it
includes your keywords and names.

CleanedIn is independent of LinkedIn Corporation.

## Browser paragraphs

**Chrome Web Store:** In Chrome on desktop, use the toolbar popup or dock
the panel beside your feed. Chrome can sync category choices, filtering,
badge and panel switches. Names and keywords stay in this browser profile.

**Microsoft Edge Add-ons:** Open CleanedIn from Extensions in desktop Edge
to adjust the same rules you see on the feed. Edge can sync category choices
and the main, badge and panel switches. Your private lists stay local.

**Firefox Add-ons:** Use the toolbar popup in desktop Firefox and allow
access to www.linkedin.com. Firefox can sync category choices and the main,
badge and panel switches. Names and keywords stay local.

**Safari:** Enable CleanedIn in Safari Extensions and allow access to
www.linkedin.com. On a Mac, use the panel or toolbar. On iPhone and iPad,
open the website in Safari and tap Open to change filters. Settings stay
on that device. Use a private export to move your rules to another device.
The extension does not filter the LinkedIn app.

## What's new

Settings now update across the panel and popup. Filtering follows navigation
and changes to posts as you scroll. Compact controls fit touch screens.
Download a feed report with counts and timings if filtering looks incomplete.

## Reviewer notes

- [Privacy](https://cleanedin.yasingedik.com/privacy-policy.html) ·
  [Support](https://github.com/yasingedik/cleanedin/issues)
- Rebuild from the submitted revision with Node 24 and `npm ci`. Use
  `npm run ai:check` for the four web packages and the
  [Safari guide](safari/README.md) for the Apple host.
- Use a test account on the web feed. Toggle a category, check its effect,
  reveal a hidden post and reload. No separate CleanedIn sign-in is needed.
  LinkedIn markup varies. Missing categories on a particular feed do not
  establish successful detection.

## Prepare the review kit

After a clean Node 24 quick check, run `npm run preview:release`, then
`node --test scripts/review-kit.test.mjs` and `node scripts/review-kit.mjs`
on Linux with Git, unzip and access to the npm registry. The last command
rebuilds from a temporary extraction of the tracked reviewer source and
fails on a Firefox ZIP hash mismatch. See [build instructions](../BUILD-FIREFOX.md).

CI adds `--complete` after candidate assembly. In the release-preview
artifact, compare the files under kit/ to the job summary hashes. Read
readiness.md alongside the candidate. The four JSON files are separate
listing drafts and privacy answers for manual review. They contain no
publishing credentials. The Safari ZIP is only a web input. The Firefox
source ZIP is for reviewers and must stay separate from the install ZIP.
