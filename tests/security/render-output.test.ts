import { afterEach, expect, it } from 'vitest';
import { PostEffects } from '../../src/ui/post-effects';
import { evaluate as evaluatePost, features, settings } from '../fixtures/baseline/helpers';

const effects = new PostEffects(features);

afterEach(() => {
  effects.dispose();
  document.body.innerHTML = '';
});

it.each([
  '<img src=x onerror=alert(1)>',
  '<script>alert(1)</script>',
  '"><svg onload=alert(1)>'
])('renders matched keyword as literal badge text: %s', (payload) => {
  const root = document.createElement('article');
  root.setAttribute('data-urn', 'urn:li:activity:9001');
  root.textContent = `Fixture literal ${payload}`;
  document.body.append(root);
  const config = settings({
    excludeKeywordsAction: 'hide',
    excludeKeywords: [payload]
  });
  const post = features(root);
  const decision = evaluatePost(post, config);
  expect(decision.reasons.map((reason) => reason.kind)).toEqual(['exclude_keyword_match']);
  effects.render(post, decision, config);
  const badge = root.previousElementSibling!;
  expect(badge.querySelector('span')?.textContent).toBe(
    `Post hidden (keyword: "${payload}")`
  );
  expect(
    badge.querySelectorAll('script, img, svg, [onerror], [onload]')
  ).toHaveLength(0);
  expect(root.classList.contains('cleanedin-hidden')).toBe(true);
  badge.querySelector<HTMLButtonElement>('button')!.click();
  expect(root.classList.contains('cleanedin-hidden')).toBe(false);
  expect(root.textContent).toBe(`Fixture literal ${payload}`);
});

it('renders a matched name as text and removes its control on disposal', () => {
  const root = document.createElement('article');
  root.dataset.urn = 'urn:li:activity:9002';
  document.body.append(root);
  const post = features(root);
  const reason = { kind: 'hidden_name_match' as const, matchedName: 'Fixture <img src=x onerror=alert(1)>' };
  effects.render(post, { hide: true, reasons: [reason], primaryReason: reason, isUnknown: false }, settings());
  const badge = root.previousElementSibling!;
  expect(badge.querySelector('span')?.textContent).toBe('Post hidden (name: ' + reason.matchedName + ')');
  expect(badge.querySelector('img, [onerror]')).toBeNull();
  effects.dispose();
  expect(badge.isConnected).toBe(false);
  expect(root.classList.contains('cleanedin-hidden')).toBe(false);
});
