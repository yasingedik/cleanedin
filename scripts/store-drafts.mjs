import assert from 'node:assert/strict';
import { filename, listings } from './candidate.mjs';

const stores = {
  chrome: 'Chrome Web Store',
  edge: 'Microsoft Edge Add-ons',
  firefox: 'Firefox Add-ons',
  safari: 'Safari'
};

export function draft(text, record, target) {
  const { version, revision, sha256 } = record;
  const [intro, shared, paragraphs, changes] = text.trim().replaceAll('\r\n', '\n').split(/^## .+$/m);
  assert.equal(intro.split('\n')[0], '# Store copy for ' + version);
  const field = (source, name) => {
    const prefix = '**' + name + ':** ';
    const matches = source.trim().split(/\n\n+/).filter(p => p.startsWith(prefix));
    assert.equal(matches.length, 1, 'Expected one ' + name);
    const value = matches[0].slice(prefix.length).replaceAll('\n', ' ').trim();
    assert.ok(value);
    return value;
  };
  const store = stores[target];
  const archive = filename(target, version);
  const safari = target === 'safari';
  assert.match(sha256[archive], /^[a-f0-9]{64}$/);
  const identity = { ...listings, firefox: 'cleanedin@yasingedik.github.io', safari: 'io.github.yasingedik.CleanedIn' };
  return {
    status: 'Draft for human review. No submission or approval.',
    store, version, revision, identity: identity[target],
    input: { archive, sha256: sha256[archive], purpose: safari ?
      'Web input only. Signed app and extension required separately.' : 'Unsigned candidate for review.' },
    name: field(intro, 'Name'), summary: field(intro, 'Short description'),
    description: shared.trim() + '\n\n' + field(paragraphs, store),
    changes: changes.trim(),
    support: 'https://github.com/yasingedik/cleanedin/issues',
    privacy: 'https://cleanedin.yasingedik.com/privacy-policy.html',
    disclosures: {
      purpose: 'Filter rendered LinkedIn feed posts using rules chosen by the user.',
      site: 'https://www.linkedin.com/* lets the content script follow navigation to the feed and read visible posts for local filtering.',
      storage: 'Remember filters and interface choices. Names and keyword lists stay in local extension storage.',
      sync: safari ? 'Device local only. No browser sync.' :
        'The browser may sync category actions, filtering, badge and panel switches if enabled.',
      sharing: 'No feed data or settings sent to the developer. No ads, telemetry or third-party analytics.',
      files: 'User initiated JSON backups include private terms and names. Local feed reports contain status, counts and timings.'
    },
    reviewer: 'Allow site access on the LinkedIn web feed. Change a category, reveal a hidden post with Show once and reload. No CleanedIn account is required.'
  };
}
