import { afterEach, describe, expect, it, vi } from 'vitest';
import { findPostTargets } from '../../src/sites/linkedin/feed-root';
import {
  applyPostRendering,
  clearTemporaryReveals
} from '../../src/content/render';
import { ALL_CATEGORIES } from '../../src/shared/schema';
import type {
  ConnectionLevel,
  FilterSettings,
  PostCategory,
  ProfileType
} from '../../src/shared/types';
import { element, evaluate as evaluatePost, features, loadBaseline, settings } from './baseline/helpers';

afterEach(() => {
  clearTemporaryReveals();
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const categoryCases: Array<[string, PostCategory[]]> = [
  ['ad', ['ad']],
  ['promoted', ['ad']],
  ['suggested', ['suggested']],
  ['recommendation', ['recommendation']],
  ['liked', ['liked']],
  ['loved', ['loved']],
  ['supported', ['supported']],
  ['celebrated', ['celebrated']],
  ['funny', ['funny']],
  ['insightful', ['insightful']],
  ['commented', ['commented']],
  ['followed', ['followed']],
  ['shared', ['shared']],
  ['video', ['video']],
  ['poll', ['poll']],
  ['image', ['image']],
  ['link', ['link']],
  ['carousel', ['carousel']],
  ['multiple', ['ad', 'video', 'liked', 'loved', 'link']],
  ['unknown', []],
  ['promotion-story', []],
  ['avatar-only', []],
  ['internal-link', []],
  ['following-up', []]
];

describe('frozen category and rendering baseline', () => {
  it('freezes user-facing defaults before migration work', () => {
    const config = settings();
    expect(config).toMatchObject({
      enabled: true,
      showBadgeOnHidden: true,
      showInFeedOptionsPanel: true,
      includeKeywords: [],
      includeKeywordsAction: 'off',
      excludeKeywords: [],
      excludeKeywordsAction: 'off',
      hiddenNames: [],
      hiddenNamesAction: 'off',
      ageFilter: { action: 'off', maxAgeDays: null },
      debug: false,
      schemaVersion: 6
    });
    expect(
      Object.entries(config.categoryActions).filter(
        ([, action]) => action === 'hide'
      )
    ).toEqual([['ad', 'hide']]);
    expect(
      Object.values(config.connectionLevelActions).every(
        (action) => action === 'show'
      )
    ).toBe(true);
    expect(
      Object.values(config.profileTypeActions).every(
        (action) => action === 'show'
      )
    ).toBe(true);
  });

  it('covers every existing category with an explicit fixture expectation', () => {
    expect(
      [...new Set(categoryCases.flatMap(([, labels]) => labels))].sort()
    ).toEqual([...ALL_CATEGORIES].sort());
  });

  it.each(categoryCases)(
    '%s extracts exact ordered labels and obeys hide/show/disable',
    (name, expected) => {
      loadBaseline('categories.html');
      const root = element(`[data-case="${name}"]`);
      const post = features(root);
      expect([...post.facts.labels]).toEqual(expected);
      for (const label of post.facts.labels) {
        expect(post.classification.evidence[label]?.length).toBeGreaterThan(0);
      }
      const config = settings();
      // Every category is enabled for this check; negative fixtures must stay visible.
      for (const category of ALL_CATEGORIES)
        config.categoryActions[category] = 'hide';
      const decision = evaluatePost(post, config);
      expect(decision.hide).toBe(expected.length > 0);
      expect(decision.primaryReason).toEqual(expected.length ? { kind: 'category_match', category: expected[0] } : null);
      expect(decision.reasons).toEqual(expected.map((category) => ({ kind: 'category_match', category })));
      applyPostRendering(post, decision, config);
      expect(root.classList.contains('cleanedin-hidden')).toBe(decision.hide);
      expect(document.querySelectorAll('.cleanedin-badge')).toHaveLength(
        decision.hide ? 1 : 0
      );
      if (decision.hide)
        expect(root.previousElementSibling?.textContent).toContain(
          'Post hidden'
        );

      config.enabled = false;
      applyPostRendering(post, evaluatePost(post, config), config);
      expect(root.classList.contains('cleanedin-hidden')).toBe(false);
      expect(root.hasAttribute('data-cleanedin-hidden')).toBe(false);
      expect(document.querySelectorAll('.cleanedin-badge')).toHaveLength(0);
      expect(root.isConnected).toBe(true);
    }
  );

  it('Show on a high-priority category does not override another hide', () => {
    loadBaseline('categories.html');
    const post = features(element('[data-case="multiple"]'));
    const config = settings();
    config.categoryActions.ad = 'show';
    config.categoryActions.video = 'hide';
    config.categoryActions.liked = 'hide';
    expect(evaluatePost(post, config).primaryReason).toEqual({ kind: 'category_match', category: 'video' });
    config.categoryActions.video = 'show';
    config.categoryActions.loved = 'hide';
    expect(evaluatePost(post, config).primaryReason).toEqual({ kind: 'category_match', category: 'liked' });
  });

  it('preserves reveal across reevaluation and replacement, and resets it explicitly', () => {
    loadBaseline('categories.html');
    let root = element('[data-case="ad"]');
    const config = settings();
    const render = () => {
      const post = features(root);
      applyPostRendering(post, evaluatePost(post, config), config);
    };
    render();
    root.previousElementSibling
      ?.querySelector<HTMLButtonElement>('button')
      ?.click();
    render();
    expect(root.classList.contains('cleanedin-hidden')).toBe(false);
    const replacement = root.cloneNode(true) as HTMLElement;
    root.replaceWith(replacement);
    root = replacement;
    render();
    expect(root.classList.contains('cleanedin-hidden')).toBe(false);
    clearTemporaryReveals();
    render();
    expect(root.classList.contains('cleanedin-hidden')).toBe(true);
    expect(document.querySelectorAll('.cleanedin-badge')).toHaveLength(1);
  });
});

function wrappedPost() {
  loadBaseline('structures.html');
  return features(
    element('#wrapped'),
    element('#wrapped [data-view-name="feed-full-update"]')
  );
}

describe('frozen filter semantics', () => {
  it.each<[string, Partial<FilterSettings>, boolean]>([
    [
      'include any match, normalized',
      {
        includeKeywordsAction: 'hide',
        includeKeywords: [' CLOUD ', 'unmatched']
      },
      false
    ],
    [
      'include none matches',
      {
        includeKeywordsAction: 'hide',
        includeKeywords: ['unmatched', 'absent']
      },
      true
    ],
    [
      'empty include list',
      { includeKeywordsAction: 'hide', includeKeywords: [] },
      false
    ],
    [
      'include off',
      { includeKeywordsAction: 'off', includeKeywords: ['absent'] },
      false
    ],
    [
      'exclude substring',
      { excludeKeywordsAction: 'hide', excludeKeywords: ['INFRA'] },
      true
    ],
    [
      'exclude no match',
      { excludeKeywordsAction: 'hide', excludeKeywords: ['absent'] },
      false
    ],
    [
      'regex is literal',
      { excludeKeywordsAction: 'hide', excludeKeywords: ['cloud.*'] },
      false
    ],
    [
      'exclude off',
      { excludeKeywordsAction: 'off', excludeKeywords: ['cloud'] },
      false
    ],
    [
      'actor name',
      { hiddenNamesAction: 'hide', hiddenNames: ['fixture author'] },
      true
    ],
    [
      'mentioned name, not author-only',
      { hiddenNamesAction: 'hide', hiddenNames: ['Fixture Mention'] },
      true
    ],
    [
      'name boundary',
      { hiddenNamesAction: 'hide', hiddenNames: ['Fixture Auth'] },
      false
    ],
    [
      'names off',
      { hiddenNamesAction: 'off', hiddenNames: ['Fixture Author'] },
      false
    ],
    ['age equality', { ageFilter: { action: 'hide', maxAgeDays: 2 } }, false],
    ['age exceeds', { ageFilter: { action: 'hide', maxAgeDays: 1 } }, true],
    ['age off', { ageFilter: { action: 'off', maxAgeDays: 1 } }, false]
  ])('%s', (_, patch, hide) => {
    const post = wrappedPost();
    const config = settings(patch);
    const decision = evaluatePost(post, config);
    expect(decision.hide).toBe(hide);
    applyPostRendering(post, decision, config);
    expect(post.handle.root.classList.contains('cleanedin-hidden')).toBe(hide);
  });

  it('preserves explanation precedence when every filter matches', () => {
    const post = wrappedPost();
    const config = settings({
      includeKeywordsAction: 'hide',
      includeKeywords: ['absent'],
      excludeKeywordsAction: 'hide',
      excludeKeywords: ['cloud'],
      hiddenNamesAction: 'hide',
      hiddenNames: ['Fixture Author'],
      ageFilter: { action: 'hide', maxAgeDays: 1 }
    });
    config.categoryActions.video = 'hide';
    config.connectionLevelActions.first = 'hide';
    config.profileTypeActions.individual = 'hide';
    const expectations = [
      [
        'category_match',
        () => {
          config.categoryActions.video = 'show';
        }
      ],
      [
        'include_keyword_miss',
        () => {
          config.includeKeywordsAction = 'off';
        }
      ],
      [
        'exclude_keyword_match',
        () => {
          config.excludeKeywordsAction = 'off';
        }
      ],
      [
        'hidden_name_match',
        () => {
          config.hiddenNamesAction = 'off';
        }
      ],
      [
        'connection_level_match',
        () => {
          config.connectionLevelActions.first = 'show';
        }
      ],
      [
        'profile_type_match',
        () => {
          config.profileTypeActions.individual = 'show';
        }
      ],
      [
        'age_exceeded',
        () => {
          config.ageFilter.action = 'off';
        }
      ]
    ] as const;
    for (const [index, [reason, turnOff]] of expectations.entries()) {
      const decision = evaluatePost(post, config);
      expect(decision.primaryReason?.kind).toBe(reason);
      expect(decision.reasons.map((match) => match.kind)).toEqual(expectations.slice(index).map(([kind]) => kind));
      if (reason === 'include_keyword_miss') {
        applyPostRendering(post, decision, config);
        const badge = post.handle.root.previousElementSibling;
        expect(badge?.querySelector('span')?.textContent).toBe('Post hidden (missing include: "absent")');
        expect(badge?.getAttribute('data-cleanedin-tone')).toBe('keyword');
      }
      turnOff();
    }
    expect(evaluatePost(post, config).hide).toBe(false);
  });

  it.each<[string, ConnectionLevel]>([
    ['Following', 'following'],
    ['1st', 'first'],
    ['2nd', 'second'],
    ['3rd+', 'third_plus']
  ])('extracts and filters %s connections', (token, expected) => {
    document.body.innerHTML = `<article><header data-view-name="feed-actor"><a href="https://www.linkedin.com/in/fixture-person">Fixture Person</a> • ${token} <time>2h</time></header><p>Fixture update</p></article>`;
    const post = features(element('article'));
    expect(post.facts.connectionLevel).toBe(expected);
    const config = settings();
    config.connectionLevelActions[expected] = 'hide';
    expect(evaluatePost(post, config).reasons.map((match) => match.kind)).toEqual([
      'connection_level_match'
    ]);
    config.connectionLevelActions[expected] = 'show';
    expect(evaluatePost(post, config).hide).toBe(false);
  });

  it.each<[string, ProfileType]>([
    ['in', 'individual'],
    ['company', 'company'],
    ['groups', 'group'],
    ['', 'other']
  ])('extracts and filters %s profile type', (path, expected) => {
    document.body.innerHTML = `<article>${path ? `<a data-view-name="feed-actor" href="https://www.linkedin.com/${path}/fixture">Fixture Publisher</a>` : ''}<p>Plain update</p></article>`;
    const post = features(element('article'));
    expect(post.facts.profileType).toBe(expected);
    const config = settings();
    config.profileTypeActions[expected] = 'hide';
    expect(evaluatePost(post, config).reasons.map((match) => match.kind)).toEqual([
      'profile_type_match'
    ]);
    config.profileTypeActions[expected] = 'show';
    expect(evaluatePost(post, config).hide).toBe(false);
  });

  it('limits body name matching to the first 520 characters', () => {
    document.body.innerHTML = '<article><p></p></article>';
    const root = element('article');
    element('p').textContent = `${'x'.repeat(530)} Fixture Mention`;
    expect(
      evaluatePost(
        features(root),
        settings({
          hiddenNamesAction: 'hide',
          hiddenNames: ['Fixture Mention']
        })
      ).hide
    ).toBe(false);
    element('p').textContent = `${'x'.repeat(400)} Fixture Mention`;
    expect(
      evaluatePost(
        features(root),
        settings({
          hiddenNamesAction: 'hide',
          hiddenNames: ['Fixture Mention']
        })
      ).hide
    ).toBe(true);
  });

  it('uses a fixed clock for absolute timestamps', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-01T12:00:00Z'));
    document.body.innerHTML =
      '<article><time datetime="2026-08-30T12:00:00Z">Fixture timestamp</time></article>';
    const post = features(element('article'));
    expect(post.facts.publishedAtMs).toBe(post.observedAtMs - 48 * 3_600_000);
  });
});

describe('DOM shapes and identity', () => {
  it('excludes comment signals inside the feature root (#26)', () => {
    loadBaseline('structures.html');
    const post = features(element('#comment-leak'));
    expect(post.facts).toMatchObject({
      actorNames: [], profileType: 'other', publishedAtMs: null, hasTimestamp: false,
      connectionLevel: null, labels: [], textContent: 'Plain fixture body.'
    });
    expect(evaluatePost(post, settings({
      excludeKeywordsAction: 'hide',
      excludeKeywords: ['comment-only keyword']
    })).hide).toBe(false);
    expect(element('#comment-leak video')).toBeDefined();
  });

  it('discovers one outer wrapper, extracts inner facts and hides the whole card', () => {
    loadBaseline('structures.html');
    const targets = findPostTargets(element('[data-testid="mainFeed"]'));
    const target = targets.find(
      (candidate) => candidate.renderRoot.id === 'wrapped'
    );
    expect(target).toBeDefined();
    expect(
      targets.some((candidate) => candidate.renderRoot.id === 'inner-article')
    ).toBe(false);
    const post = features(target!.renderRoot, target!.featureRoot);
    expect(post.identity.postId).toBe('urn:li:activity:2001');
    expect(post.facts.connectionLevel).toBe('first');
    expect(post.facts.actorNames).not.toContain('Fixture Commenter');
    expect(post.facts.textContent).not.toContain('Comment-only keyword');
    const config = settings({
      excludeKeywordsAction: 'hide',
      excludeKeywords: ['cloud']
    });
    applyPostRendering(post, evaluatePost(post, config), config);
    expect(element('#wrapped').classList.contains('cleanedin-hidden')).toBe(
      true
    );
    expect(element('#comments').closest('.cleanedin-hidden')).toBe(
      element('#wrapped')
    );
    expect(
      element('#inner-article').classList.contains('cleanedin-hidden')
    ).toBe(false);
  });

  it('keeps missing fields explicit and fallback identity deterministic', () => {
    loadBaseline('structures.html');
    const post = features(element('#missing'));
    expect(post.identity.source).toBe('fallback_hash');
    expect(post.facts).toMatchObject({
      publishedAtMs: null,
      hasTimestamp: false,
      connectionLevel: null,
      profileType: 'other',
      actorNames: []
    });
    expect(
      evaluatePost(
        post,
        settings({ ageFilter: { action: 'hide', maxAgeDays: 1 } })
      ).hide
    ).toBe(false);
    const first = features(element('#fallback-a'));
    expect(
      features(element('#fallback-a').cloneNode(true) as HTMLElement).identity.postId
    ).toBe(first.identity.postId);
    expect(features(element('#fallback-b')).identity.postId).not.toBe(first.identity.postId);
  });

  it('keeps identity and content revision separate from serializable facts', () => {
    document.body.innerHTML = '<article data-urn="urn:li:activity:8123"><time>2d</time><p>First</p></article>';
    const root = element('article');
    const first = features(root);
    expect(JSON.parse(JSON.stringify(first.facts))).toEqual(first.facts);
    expect(first.facts).not.toHaveProperty('handle');
    expect(first.facts).not.toHaveProperty('identity');
    expect(first.facts).not.toHaveProperty('contentRevision');
    expect(features(root).contentRevision).toBe(first.contentRevision);
    element('p').textContent = 'Second';
    const edited = features(root);
    expect(edited.identity).toEqual(first.identity);
    expect(edited.handle.root).toBe(root);
    expect(edited.contentRevision).not.toBe(first.contentRevision);
  });

  it('keeps quoted text and video on the nested post, not its parent (#26)', () => {
    loadBaseline('structures.html');
    const post = features(element('#nested-parent'));
    expect(post.identity.postId).toBe('urn:li:activity:2002');
    expect(post.facts.labels).not.toContain('video');
    expect(post.facts.textContent).not.toContain('A quoted fixture post.');
    const child = features(element('#nested-child'));
    expect(child.identity.postId).toBe('urn:li:activity:2003');
    expect(child.facts.labels).toContain('video');
    expect(child.facts.textContent).toContain('A quoted fixture post.');
    const config = settings();
    config.categoryActions.video = 'hide';
    expect(evaluatePost(post, config).hide).toBe(false);
    expect(evaluatePost(child, config).hide).toBe(true);
  });
});
