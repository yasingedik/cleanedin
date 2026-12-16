import { describe, expect, it } from 'vitest';
import { extractPostObservations } from '../../src/sites/linkedin/extractor';
import { findActionClusterSeedRoots, findPostTargets, resolveFeedRoot } from '../../src/sites/linkedin/feed-root';
import { resolveLinkedInLeftRailMountTarget } from '../../src/sites/linkedin/panel-mount';
import { derivePostIdentity } from '../../src/sites/linkedin/post-id';
import { element, evaluate, features, settings } from './baseline/helpers';

describe('LinkedIn markup variants', () => {
  it.each([
    '<main><section id="feed" data-testid="mainFeed"></section></main>',
    '<section id="feed" data-testid="mainFeed"></section>',
    '<main><div id="feed" class="scaffold-finite-scroll__content"></div></main>',
    '<main><div id="feed" data-finite-scroll-hotkey-context></div></main>',
    '<main><div id="feed" data-view-name="feed"></div></main>',
    '<main id="feed" role="main"></main>',
    '<main id="feed"></main>'
  ])('selects the feed by structure: %s', (markup) => {
    document.body.innerHTML = markup;
    expect(resolveFeedRoot()).toBe(element('#feed'));
  });

  it('keeps an unsupported container distinct from a plain post', () => {
    document.body.innerHTML = '<section>Unrecognized</section><article>Plain text</article>';
    expect(resolveFeedRoot()).toBeNull();
    expect(features(element('section')).classification.structure).toBe('unknown');
    expect(features(element('article')).classification.structure).toBe('recognized');
  });

  it('rejects a feed masquerading as a sidebar', () => {
    document.body.innerHTML = '<aside class="scaffold-layout__sidebar"><div data-testid="mainFeed"></div></aside>';
    expect(resolveLinkedInLeftRailMountTarget()).toBeNull();
    element('aside').innerHTML = '<div data-view-name="identity-module"></div>';
    expect(resolveLinkedInLeftRailMountTarget()).toBe(element('aside'));
  });

  it('requires a complete action cluster owned by the post', () => {
    const body = 'Fixture text '.repeat(12);
    const actions = '<button>Like</button><button>Comment</button>';
    document.body.innerHTML = `<main>
      <article id="complete">${body}${actions}<button>Send</button></article>
      <article>${body}${actions}<div class="comments-comment-item"><button>Send</button></div></article>
      <article>${body}${actions}</article>
    </main>`;
    expect(findActionClusterSeedRoots()).toEqual([element('#complete')]);
  });

  it('keeps commentary searchable without treating its prose, links or buttons as metadata', () => {
    document.body.innerHTML = `<article>
      <div data-view-name="feed-commentary" data-activity-type="LOVE">
        Suggested: A liked this. Promoted to manager. 2d
        <a href="https://www.linkedin.com/company/example">Fixture Company</a>
        <button aria-label="Promoted">Following</button><time>3h</time>
      </div>
    </article>`;
    const root = element('article');
    const { observations } = extractPostObservations(root);
    expect(JSON.parse(JSON.stringify(observations))).toEqual(observations);
    const post = features(root);
    expect(post.facts).toMatchObject({
      labels: [],
      actorNames: [],
      profileType: 'other',
      connectionLevel: null,
      publishedAtMs: null
    });
    expect(evaluate(post, settings({ excludeKeywords: ['manager'], excludeKeywordsAction: 'hide' })).hide).toBe(true);
    root.setAttribute('data-activity-type', 'LOVE');
    const revised = features(root);
    expect(revised.contentRevision).not.toEqual(post.contentRevision);
    expect(revised.classification.evidence.loved).toEqual(['activity-attribute']);
  });

  it.each([
    ['<span data-urn="urn:li:share:10"></span>', 'strong_attr', 'strong'],
    ['<a href="https://www.linkedin.com/feed/update/urn:li:activity:11"></a>', 'feed_update_url', 'strong'],
    ['<div componentkey="update_urn:li:ugcPost:12"></div>', 'componentkey', 'strong'],
    ['<a href="https://www.linkedin.com/feed/update/opaque"></a>', 'feed_update_url', 'weak'],
    ['<a href="https://notlinkedin.com/feed/update/urn:li:activity:13"></a>', 'fallback_hash', 'weak']
  ])('grades identity for %s', (markup, source, strength) => {
    document.body.innerHTML = '<article>' + markup + '</article>';
    expect(derivePostIdentity(element('article'))).toMatchObject({ source, strength });
  });

  it('distinguishes a wrapped primary article from one following the post commentary', () => {
    document.body.innerHTML = `<div data-view-name="feed-full-update">
      <article data-urn="urn:li:share:17"><header>Fixture author</header><video></video></article>
    </div>`;
    const root = element('div');
    expect(features(root).facts.labels).toContain('video');
    root.insertAdjacentHTML('afterbegin', '<p data-view-name="feed-commentary">Parent commentary</p>');
    const parent = features(root);
    expect(parent.identity.source).toBe('fallback_hash');
    expect(parent.facts.labels).not.toContain('video');
  });

  it('does not borrow a nested feature, comment key or quoted identity', () => {
    document.body.innerHTML =
      '<main><article id="outer"><p>Fixture parent with enough text to qualify as a feed post without borrowing signals from children.</p><time>3h</time></article></main>';
    const root = element('#outer');
    const before = features(root);
    root.insertAdjacentHTML(
      'beforeend',
      `
      <article><div data-view-name="feed-full-update" data-urn="urn:li:share:14"><video></video></div></article>
      <div data-view-name="quoted-content"><div componentkey="replaceableComment_urn:li:comment:(urn:li:ugcPost:15,1)"></div></div>
      <div class="comments-comments-list"><a href="https://www.linkedin.com/feed/update/urn:li:activity:16">Comment</a></div>`
    );
    const post = features(root);
    expect(post.identity).toEqual(before.identity);
    expect(post.contentRevision).toBe(before.contentRevision);
    expect(findPostTargets(document).map(({ featureRoot }) => featureRoot)).toEqual([root]);
  });
});

describe('classifier boundaries across feed variants', () => {
  it.each([
    ['download', 'Download'],
    ['read_more', 'Read more'],
    ['add_comment', 'Add comment'],
    ['load-more', 'Load more']
  ])('does not mistake %s for a paid promotion', (control, label) => {
    document.body.innerHTML = `<article><button data-control-name="${control}">${label}</button></article>`;
    const post = features(element('article'));
    expect(post.facts.labels).not.toContain('ad');
    expect(evaluate(post, settings()).hide).toBe(false);
  });

  it.each([
    '<div role="article"><button data-control-name="feed-ad-menu">More</button></div>',
    '<div data-view-name="feed-full-update"><span data-view-tracking-scope="SPONSORED_UPDATE_SERVED"></span></div>',
    '<li role="listitem"><header><span>Pro</span><span>moted</span></header></li>'
  ])('keeps ad signals on alternate card layouts: %s', (markup) => {
    document.body.innerHTML = markup;
    const post = features(element('body > *'));
    expect(post.classification.evidence.ad?.length).toBeGreaterThan(0);
    expect(evaluate(post, settings()).primaryReason).toEqual({ kind: 'category_match', category: 'ad' });
  });

  it.each(['quoted-content', 'reshared-content', 'comment-body'])('ignores %s recommendations and paid media', (section) => {
    document.body.innerHTML = `<article><header>Project notes</header><div data-view-name="${section}">
      <header>Feed post Recommended for you</header><video data-sponsored-update="true"></video>
      <a href="https://example.org/sample">Read</a></div></article>`;
    expect(features(element('article')).facts.labels).toEqual([]);
  });

  it('recognizes a split recommendation heading but not the same words in commentary', () => {
    document.body.innerHTML = `<article><header>Feed post <span>Jobs recommended</span> for you</header></article>
      <article><p data-testid="expandable-text-box">Feed post Jobs recommended for you</p></article>`;
    expect(features(element('article')).classification.evidence.recommendation).toEqual(['lead']);
    expect(features(element('article:last-child')).facts.labels).toEqual([]);
  });
});
