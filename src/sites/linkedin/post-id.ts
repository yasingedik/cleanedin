import { postScope, type PostScope } from './scope';

const PRIMARY_ID_ATTRIBUTES = [
  'data-urn',
  'data-id',
  'data-activity-urn',
  'data-update-id',
  'data-occludable-job-id',
  'id'
] as const;
const STRUCTURAL_ID_SELECTOR = '[data-urn], [data-id], [data-activity-urn], [data-update-id], [data-occludable-job-id]';
const LINKEDIN_HOST = 'linkedin.com';
const COMPONENT_KEY_SELECTOR = '[componentkey]';

type UrnType = 'activity' | 'ugcPost' | 'share';
export type PostIdSource = 'strong_attr' | 'feed_update_url' | 'componentkey' | 'fallback_hash';

export type PostIdentity = {
  postId: string;
  source: PostIdSource;
  strength: 'strong' | 'weak';
};

/**
 * FNV1a hash for post deduplication and tracking.
 *
 * WARNING: This is NOT cryptographically secure.
 * Use only for internal deduplication and feature matching.
 * Do NOT use for authorization, integrity verification, or security-sensitive operations.
 */
export function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;

  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }

  return (hash >>> 0).toString(16);
}

function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

function firstNonEmpty(values: Array<string | null | undefined>): string | null {
  for (const value of values) {
    if (value && value.trim()) {
      return value.trim();
    }
  }

  return null;
}

function uniqueNonEmpty(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.map((value) => value?.trim() ?? '').filter(Boolean))];
}

function normalizeUrnCandidate(value: string): string | null {
  const match = value.match(/urn:li:(activity|ugcpost|share):(\d+)/i);
  if (!match || !match[1] || !match[2]) {
    return null;
  }

  const rawType = match[1].toLowerCase();
  const urnType: UrnType = rawType === 'ugcpost' ? 'ugcPost' : rawType === 'activity' ? 'activity' : 'share';
  return `urn:li:${urnType}:${match[2]}`;
}

function extractUrnFromText(value: string): string | null {
  const normalized = normalizeUrnCandidate(value);
  if (normalized) {
    return normalized;
  }

  const token = value.match(/urn:li:(activity|ugcpost|share):\d+/i)?.[0] ?? null;
  return token ? normalizeUrnCandidate(token) : null;
}

function normalizeUpdateLink(urlLike: string): string | null {
  try {
    const url = new URL(urlLike, 'https://www.linkedin.com');
    if (
      !(url.hostname === LINKEDIN_HOST || url.hostname.endsWith('.linkedin.com')) ||
      !url.pathname.includes('/feed/update/')
    ) {
      return null;
    }

    const canonical = `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
    return canonical;
  } catch {
    return null;
  }
}

function extractUrnFromUpdateUrl(urlLike: string): string | null {
  try {
    const url = new URL(urlLike, 'https://www.linkedin.com');
    if (
      !(url.hostname === LINKEDIN_HOST || url.hostname.endsWith('.linkedin.com')) ||
      !url.pathname.includes('/feed/update/')
    ) {
      return null;
    }

    const index = url.pathname.indexOf('/feed/update/');
    const tail = decodeURIComponent(url.pathname.slice(index + '/feed/update/'.length));
    const directPathToken = tail.split('/').filter(Boolean)[0] ?? '';

    const fromPath = extractUrnFromText(directPathToken);
    if (fromPath) {
      return fromPath;
    }

    const fromPathFallback = extractUrnFromText(tail);
    if (fromPathFallback) {
      return fromPathFallback;
    }

    const fromQuery = extractUrnFromText(url.search);
    if (fromQuery) {
      return fromQuery;
    }

    return null;
  } catch {
    return null;
  }
}

function isNonUniqueCompanyPostsUrl(urlLike: string): boolean {
  try {
    const url = new URL(urlLike, 'https://www.linkedin.com');
    return /^\/company\/[^/]+\/posts\/?$/i.test(url.pathname);
  } catch {
    return false;
  }
}

function normalizeLinkForFallback(urlLike: string): string | null {
  try {
    const url = new URL(urlLike, 'https://www.linkedin.com');
    const hostname = url.hostname.toLowerCase();
    if (hostname === LINKEDIN_HOST || hostname.endsWith(`.${LINKEDIN_HOST}`)) {
      return `${url.pathname}${url.search ? url.search : ''}`;
    }

    return `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
}

function collectStrongAttributeCandidates(renderRoot: HTMLElement, scope: PostScope): string[] {
  const nodes = [renderRoot, scope.root, ...scope.all(STRUCTURAL_ID_SELECTOR).slice(0, 20)];
  return uniqueNonEmpty(nodes.flatMap((node) => PRIMARY_ID_ATTRIBUTES.map((attr) => node.getAttribute(attr))));
}

function collectFeedUpdateLinks(scope: PostScope): string[] {
  return uniqueNonEmpty(
    scope
      .all<HTMLAnchorElement>('a[href*="/feed/update/"]')
      .slice(0, 30)
      .map((anchor) => anchor.href)
  );
}

function collectComponentKeyCandidates(renderRoot: HTMLElement, scope: PostScope): string[] {
  // A replaceable comment key can encode its owning post's URN. Read only
  // that key as identity evidence, never the comment's content or links.
  const nodes = [renderRoot, scope.root, ...scope.all(COMPONENT_KEY_SELECTOR).slice(0, 80)];
  const keys = nodes.map((node) => node.getAttribute('componentkey'));
  for (const node of scope.root.querySelectorAll('[componentkey*="replaceableComment_"]')) {
    if (node.parentElement && !scope.owns(node.parentElement)) continue;
    const key = node.getAttribute('componentkey');
    if (key?.includes('urn:li:comment:(')) keys.push(key);
    if (keys.length >= 80) break;
  }
  return uniqueNonEmpty(keys);
}

function fallbackPayload(scope: PostScope, links: string[]): string {
  const { all, first, text } = scope;
  const updateLinks = links.map(normalizeUpdateLink).filter(Boolean).slice(0, 6).join('|');
  const actors = uniqueNonEmpty(
    all<HTMLAnchorElement>('a[href*="/in/"], a[href*="/company/"], a[href*="/school/"], a[href*="/groups/"]')
      .slice(0, 6)
      .flatMap((link) => [normalizeText(text(link)), normalizeLinkForFallback(link.href)])
  ).join('|');
  const time = first('time');
  const timestamp = firstNonEmpty([time?.getAttribute('datetime'), text(time)]);
  const destinations = uniqueNonEmpty(
    all<HTMLAnchorElement>('a[href]')
      .map((link) => link.href)
      .filter((href) => !isNonUniqueCompanyPostsUrl(href))
      .map(normalizeLinkForFallback)
      .slice(0, 10)
  )
    .sort()
    .join('|');
  const media = ['video', 'img', 'iframe', '[aria-roledescription="carousel"]', '[data-view-name*="document"]']
    .map((selector) => all(selector).length)
    .join(':');
  const firstText = (selectors: string[]) =>
    normalizeText(firstNonEmpty(selectors.map((selector) => text(first(selector)))) ?? '');
  const heading = firstText(['h1, h2, h3, h4', '[data-test-id*="actor-name"]', '[data-view-name*="feed-header-text"]']);
  const commentary = firstText(['[data-view-name*="commentary"]', '[data-view-name*="description"]', 'p']).slice(
    0,
    360
  );
  return [
    updateLinks,
    actors,
    timestamp ?? '',
    media,
    heading,
    commentary,
    destinations,
    normalizeText(text()).slice(0, 420)
  ].join('|');
}

export function derivePostIdentity(renderRoot: HTMLElement, featureRoot: HTMLElement = renderRoot): PostIdentity {
  return identifyPost(renderRoot, postScope(featureRoot));
}

export function identifyPost(renderRoot: HTMLElement, scope: PostScope): PostIdentity {
  const strongAttrCandidates = collectStrongAttributeCandidates(renderRoot, scope);
  for (const value of strongAttrCandidates) {
    const urn = extractUrnFromText(value);
    if (urn) {
      return { postId: urn, strength: 'strong', source: 'strong_attr' };
    }
  }

  const feedUpdateLinks = collectFeedUpdateLinks(scope);
  for (const link of feedUpdateLinks) {
    const urn = extractUrnFromUpdateUrl(link);
    if (urn) {
      return { postId: urn, strength: 'strong', source: 'feed_update_url' };
    }
  }

  const componentKeys = collectComponentKeyCandidates(renderRoot, scope);
  for (const key of componentKeys) {
    const urn = extractUrnFromText(key);
    if (urn) {
      return { postId: urn, strength: 'strong', source: 'componentkey' };
    }
  }

  for (const link of feedUpdateLinks) {
    const normalized = normalizeUpdateLink(link);
    if (normalized) {
      return { postId: normalized, strength: 'weak', source: 'feed_update_url' };
    }
  }

  return {
    postId: `generated:${fnv1aHash(fallbackPayload(scope, feedUpdateLinks))}`,
    strength: 'weak',
    source: 'fallback_hash'
  };
}

export function derivePostId(renderRoot: HTMLElement, featureRoot: HTMLElement = renderRoot): string {
  return derivePostIdentity(renderRoot, featureRoot).postId;
}
