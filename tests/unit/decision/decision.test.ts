import { describe, expect, it } from 'vitest';
import { decidePostVisibility } from '../../../src/features/linkedin/decision';
import { ALL_CATEGORIES } from '../../../src/shared/schema';
import type { CategoryActions, FilterSettings, PostFacts } from '../../../src/shared/types';

function createCategoryActions(action: 'show' | 'hide' = 'show'): CategoryActions {
  return ALL_CATEGORIES.reduce(
    (acc, category) => {
      acc[category] = action;
      return acc;
    },
    {} as CategoryActions
  );
}

function makeSettings(overrides: Partial<FilterSettings> = {}): FilterSettings {
  return {
    enabled: true,
    categoryActions: {
      ...createCategoryActions('show'),
      ad: 'hide'
    },
    showBadgeOnHidden: true,
    showInFeedOptionsPanel: true,
    includeKeywords: [],
    includeKeywordsAction: 'off',
    excludeKeywords: [],
    excludeKeywordsAction: 'off',
    hiddenNames: [],
    hiddenNamesAction: 'off',
    connectionLevelActions: {
      following: 'show',
      first: 'show',
      second: 'show',
      third_plus: 'show'
    },
    profileTypeActions: {
      individual: 'show',
      group: 'show',
      company: 'show',
      other: 'show'
    },
    ageFilter: { maxAgeDays: null, action: 'off' },
    debug: false,
    schemaVersion: 6,
    ...overrides
  };
}

const NOW = 1_800_000_000_000;

function makePost(overrides: Partial<PostFacts> = {}): PostFacts {
  return {
    structure: 'recognized',
    hasTimestamp: false,
    publishedAtMs: null,
    leadText: 'default content',
    actorNames: [],
    connectionLevel: null,
    profileType: null,
    labels: [],
    textContent: 'default content',
    ...overrides
  };
}

describe('decidePostVisibility', () => {
  it('hides category when its action is hide', () => {
    const settings = makeSettings();
    const post = makePost({ labels: ['ad'] });

    const decision = decidePostVisibility(post, settings, NOW);
    expect(decision.hide).toBe(true);
    expect(decision.primaryReason).toEqual({ kind: 'category_match', category: 'ad' });
  });

  it('does not hide include keywords when action is off', () => {
    const settings = makeSettings({
      includeKeywords: ['cloud'],
      includeKeywordsAction: 'off'
    });
    const post = makePost({ textContent: 'No cloud keyword here' });

    const decision = decidePostVisibility(post, settings, NOW);
    expect(decision.hide).toBe(false);
  });

  it('hides include keyword misses when action is hide', () => {
    const settings = makeSettings({
      includeKeywords: ['cloud'],
      includeKeywordsAction: 'hide'
    });
    const post = makePost({ textContent: 'No keyword here' });

    const decision = decidePostVisibility(post, settings, NOW);
    expect(decision.hide).toBe(true);
    expect(decision.primaryReason?.kind).toBe('include_keyword_miss');
    expect(decision.primaryReason).toMatchObject({ missingKeywords: ['cloud'] });
  });

  it('tracks matched exclude keyword for badge context', () => {
    const settings = makeSettings({
      excludeKeywords: ['crypto'],
      excludeKeywordsAction: 'hide'
    });
    const post = makePost({ textContent: 'This mentions crypto markets.' });

    const decision = decidePostVisibility(post, settings, NOW);
    expect(decision.hide).toBe(true);
    expect(decision.primaryReason?.kind).toBe('exclude_keyword_match');
    expect(decision.primaryReason).toMatchObject({ matchedKeyword: 'crypto' });
  });

  it('hides old posts when age filter action is hide', () => {
    const settings = makeSettings({ ageFilter: { maxAgeDays: 2, action: 'hide' } });
    const post = makePost({ publishedAtMs: NOW - 4 * 86_400_000, hasTimestamp: true });

    const decision = decidePostVisibility(post, settings, NOW);
    expect(decision.hide).toBe(true);
    expect(decision.primaryReason?.kind).toBe('age_exceeded');
  });

  it('hides when hidden name list matches actor names', () => {
    const settings = makeSettings({ hiddenNames: ['acme inc'], hiddenNamesAction: 'hide' });
    const post = makePost({ actorNames: ['acme inc'], leadText: 'Acme Inc reposted this • 2d' });

    const decision = decidePostVisibility(post, settings, NOW);
    expect(decision.hide).toBe(true);
    expect(decision.primaryReason?.kind).toBe('hidden_name_match');
    expect(decision.primaryReason).toMatchObject({ matchedName: 'acme inc' });
  });

  it('hides when selected connection level matches', () => {
    const settings = makeSettings({
      connectionLevelActions: {
        following: 'show',
        first: 'show',
        second: 'hide',
        third_plus: 'show'
      }
    });
    const post = makePost({ connectionLevel: 'second' });

    const decision = decidePostVisibility(post, settings, NOW);
    expect(decision.hide).toBe(true);
    expect(decision.primaryReason?.kind).toBe('connection_level_match');
    expect(decision.primaryReason).toMatchObject({ matchedConnectionLevel: 'second' });
  });

  it('hides when selected profile type matches', () => {
    const settings = makeSettings({
      profileTypeActions: {
        individual: 'show',
        group: 'show',
        company: 'hide',
        other: 'show'
      }
    });
    const post = makePost({ profileType: 'company' });

    const decision = decidePostVisibility(post, settings, NOW);
    expect(decision.hide).toBe(true);
    expect(decision.primaryReason?.kind).toBe('profile_type_match');
  });
});

it('advances the age of the same facts only when the supplied clock crosses the limit', () => {
  const settings = makeSettings({ ageFilter: { maxAgeDays: 2, action: 'hide' } });
  const post = makePost({ hasTimestamp: true, publishedAtMs: NOW - 2 * 86_400_000 });
  expect(decidePostVisibility(post, settings, NOW).hide).toBe(false);
  expect(decidePostVisibility(post, settings, NOW + 1).primaryReason).toEqual({
    kind: 'age_exceeded', ageLimitDays: 2
  });
  expect(decidePostVisibility(post, settings, NOW - 1).hide).toBe(false);
});

it('does not invent age or relationship matches for absent and unreadable timestamps', () => {
  const settings = makeSettings({ ageFilter: { maxAgeDays: 1, action: 'hide' } });
  settings.connectionLevelActions.first = 'hide';
  settings.profileTypeActions.other = 'hide';
  for (const hasTimestamp of [false, true]) {
    const post = makePost({ hasTimestamp });
    expect(decidePostVisibility(post, settings, NOW)).toEqual({
      hide: false, primaryReason: null, reasons: [], isUnknown: true
    });
  }
});

it('preserves classifier order, literal inclusion and secondary explanations without mutating facts', () => {
  const post = makePost({ textContent: 'ACME. Tool [v2]', labels: ['video', 'ad', 'liked'] });
  const settings = makeSettings({
    includeKeywords: ['absent', '[v2]'], includeKeywordsAction: 'hide',
    excludeKeywords: ['acme.'], excludeKeywordsAction: 'hide',
    hiddenNames: ['acme tool'], hiddenNamesAction: 'hide'
  });
  settings.categoryActions.liked = 'hide';
  const before = structuredClone(post);
  const result = decidePostVisibility(post, settings, NOW);
  expect(result.reasons).toEqual([
    { kind: 'category_match', category: 'ad' },
    { kind: 'category_match', category: 'liked' },
    { kind: 'exclude_keyword_match', matchedKeyword: 'acme.' },
    { kind: 'hidden_name_match', matchedName: 'acme tool' }
  ]);
  expect(result.primaryReason).toEqual(result.reasons[0]);
  expect(post).toEqual(before);
  settings.enabled = false;
  expect(decidePostVisibility(post, settings, NOW)).toEqual({
    hide: false, primaryReason: null, reasons: [], isUnknown: false
  });
});
