import { afterEach, expect, it, vi } from 'vitest';
import { startContent } from '../../src/content';
import { element, evaluate, features, settings } from './baseline/helpers';

const broken = '<main data-testid="mainFeed"><section data-unfamiliar="true">Unrecognized card</section></main>';
const known = '<article data-urn="urn:li:activity:3001">Ordinary post</article>';
const ambiguous =
  '<div data-update-id="opaque"><header>Feed post Suggested • Promoted • 1st • 4d</header> Sample Person</div>';
const tick = (ms = 200) => vi.advanceTimersByTimeAsync(ms);
let stop: (() => void) | undefined;

function start(markup: string) {
  vi.useFakeTimers();
  history.replaceState(null, '', '/feed/');
  document.body.innerHTML = markup;
  stop = startContent({
    settings: {
      watchSettings(apply) {
        const refresh = async () => apply(settings());
        return { ready: refresh(), refresh, dispose: vi.fn() };
      }
    },
    panel: async () => ({ popupUrl: 'about:blank', preferences: localStorage })
  });
}

afterEach(() => {
  stop?.();
  stop = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
});

it('warns about broken selectors, recovers on an unlabelled post and tracks later replacements', async () => {
  start(broken);
  await tick();
  const label = element('.cleanedin-feed-status [role=status]');
  expect(label.textContent).toContain('Checking');
  await tick(6500);
  expect(label.textContent).toContain('No posts detected');
  element('main').innerHTML = known;
  await tick();
  expect(label.textContent).toBe('Feed detected');
  expect(document.querySelector('.cleanedin-hidden')).toBeNull();
  element('main').insertAdjacentHTML('beforeend', ambiguous);
  await tick();
  expect(label.textContent).toContain('limited');
  expect(document.querySelector('.cleanedin-hidden')).toBeNull();
  const card = element('[data-update-id]');
  card.dataset.sponsoredUpdate = 'true';
  await tick();
  expect(card.classList.contains('cleanedin-hidden')).toBe(true);
  expect(label.textContent).toContain('limited');
  card.remove();
  await tick();
  expect(label.textContent).toBe('Feed detected');
  element('main').outerHTML = broken;
  await tick();
  expect(label.textContent).toContain('No posts detected');
  stop?.();
  expect(label.isConnected).toBe(false);
});

it('does not turn overlapping hints, absent keywords or guessed metadata into a hide', () => {
  document.body.innerHTML = ambiguous;
  const card = element('[data-update-id]');
  const config = settings({
    includeKeywordsAction: 'hide',
    includeKeywords: ['missing'],
    ageFilter: { action: 'hide', maxAgeDays: 1 }
  });
  config.categoryActions.suggested = 'hide';
  config.connectionLevelActions.first = 'hide';
  config.profileTypeActions.individual = 'hide';
  config.profileTypeActions.other = 'hide';
  const post = features(card);
  expect(post.classification.confidence).toBe('high');
  expect(post.classification.evidence.ad).toContain('header');
  expect(post.facts).toMatchObject({
    structure: 'unknown',
    labels: [],
    publishedAtMs: null,
    profileType: null,
    connectionLevel: null
  });
  expect(evaluate(post, config).hide).toBe(false);
  card.innerHTML += ' <time>4d</time>';
  expect(evaluate(features(card), config).reasons.map((r) => r.kind)).toEqual(['age_exceeded']);
  expect(
    evaluate(features(card), settings({ excludeKeywordsAction: 'hide', excludeKeywords: ['sample'] })).primaryReason
      ?.kind
  ).toBe('exclude_keyword_match');
  expect(
    evaluate(features(card), settings({ hiddenNamesAction: 'hide', hiddenNames: ['Sample Person'] })).primaryReason
      ?.kind
  ).toBe('hidden_name_match');
});

it('keeps only independently supported labels in their existing priority order', () => {
  document.body.innerHTML = ambiguous;
  const card = element('[data-update-id]');
  card.insertAdjacentHTML(
    'beforeend',
    '<div role="progressbar" aria-valuenow="50"></div><a href="/document/example">File</a>'
  );
  expect(features(card).facts.labels).toEqual([]);
  card.dataset.activityType = 'LOVE';
  card.dataset.sponsoredUpdate = 'true';
  card.insertAdjacentHTML('beforeend', '<video></video><a href="https://example.org/">Link</a>');
  const post = features(card);
  expect(post.facts.labels).toEqual(['ad', 'video', 'loved']);
  const config = settings();
  config.categoryActions.loved =
    config.categoryActions.video =
    config.categoryActions.link =
    config.categoryActions.suggested =
      'hide';
  expect(evaluate(post, config).reasons).toEqual(
    post.facts.labels.map((category) => ({ kind: 'category_match', category }))
  );
});

it('keeps a fallback action cluster visible when only its prose resembles an ad', async () => {
  start(
    '<main><article>Promoted • 500 followers. ' +
      'Example '.repeat(16) +
      '<button>Like</button><button>Comment</button><button>Send</button></article></main>'
  );
  await tick(7000);
  expect(element('.cleanedin-feed-status').dataset.status).toBe('limited');
  expect(element('article').classList.contains('cleanedin-hidden')).toBe(false);
});
