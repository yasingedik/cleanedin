import type { PostObservations } from '../../features/linkedin/observations';
import { BODY, type PostScope } from './scope';

const ACTOR_LINK_SELECTOR = [
  'a[data-view-name*="actor"][href]',
  'a[data-test-id*="actor"][href]',
  'a[href*="/in/"]',
  'a[href*="/company/"]',
  'a[href*="/school/"]',
  'a[href*="/groups/"]'
].join(', ');
const ACTOR_SIGNAL_SELECTOR = [
  '[data-view-name*="feed-actor"]',
  '[data-view-name*="actor"]',
  '[data-test-id*="actor"]'
].join(', ');
const CONNECTION_CONTROL_SELECTOR = 'button, [role="button"], a[role="button"]';

const IMAGE_SIGNAL_SELECTOR = [
  'img[data-test-id*="image"]',
  'figure img',
  'a[href*="/feed/update/"] img',
  '[data-test-id*="image-component"] img'
].join(', ');

const IMAGE_EXCLUDE_SELECTOR = [
  '[class*="avatar"]',
  '[data-test-id*="entity-image"]',
  '[data-test-id*="profile-photo"]',
  '[aria-label*="profile"]'
].join(', ');

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

const EXPLICIT_AD = [
  '[data-sponsored-update="true"]',
  '[data-test-ad-component]',
  '[data-ad-preview="true"]',
  '[data-view-tracking-scope*="SPONSORED_UPDATE_SERVED"]'
].join(', ');
const AD = [
  '[data-test-id*="sponsored"]',
  '[data-view-tracking-scope*="SPONSORED"]',
  '[data-view-name*="sponsored"]',
  '[aria-label*="Sponsored"]',
  '[aria-label*="Promoted"]'
].join(', ');
const PROMOTED = [
  '[data-test-id*="promoted"]',
  '[data-view-tracking-scope*="PROMOTED"]',
  '[data-view-name*="promoted"]',
  'a[href*="/ad/"]',
  '[aria-label*="Promoted"]'
].join(', ');
const VIDEO = ['video', '[data-test-id*="video"]', 'iframe[src*="youtube.com"]', 'iframe[src*="vimeo.com"]'].join(', ');
const POLL = ['[data-test-id*="poll"]', '[role="progressbar"][aria-valuenow]', 'form[action*="poll"]'].join(', ');
const CAROUSEL = [
  '[aria-roledescription="carousel"]',
  '[data-test-id*="multi-image"]',
  '[data-test-id*="document"]',
  'a[href*="/document/"]'
].join(', ');

const HEADER = 'header, h2, [data-view-name*="feed-header"], [data-view-name*="feed-actor"]';
const MODULE = [
  '[data-view-name="feed-call-to-action"]',
  '[data-view-name="feed-update-carousel"]',
  '[data-view-name="edge-creation-follow-action"]',
  '[data-testid="carousel"]'
].join(', ');

export function observePost(scope: PostScope, fallback = false): PostObservations {
  const { root, text, all, has } = scope;
  const outsideBody = (node: Element) => !node.closest(BODY);
  const metadata = <T extends HTMLElement = HTMLElement>(selector: string) => all<T>(selector).filter(outsideBody);
  const marker = (selector: string) => root.matches(selector) || all(selector).some(outsideBody);
  const read = (node: Element) => normalizeText(text(node, true));
  const actorTexts = metadata(ACTOR_SIGNAL_SELECTOR).map(read).filter(Boolean).slice(0, 20);
  const profiles = metadata<HTMLAnchorElement>(ACTOR_LINK_SELECTOR);
  const profile =
    profiles.find((link) => link.matches('[data-view-name*="feed-actor"]')) ??
    profiles.find((link) => link.matches('[data-view-name*="actor"]')) ??
    profiles[0];
  const controls = metadata(CONNECTION_CONTROL_SELECTOR);
  const controlTexts = controls
    .map((node) => normalizeText([node.getAttribute('aria-label'), node.getAttribute('title'), read(node)].join(' ')))
    .filter(Boolean);
  const headers = metadata(HEADER).slice(0, 10);
  const activityHeaders = headers.map(read).filter(Boolean);
  // Some variants place the actor, menu and promotion label in sibling nodes.
  for (const link of metadata('[data-view-name="feed-control-menu"], [data-view-name*="actor-image"]')) {
    const parent = link.parentElement;
    if (parent && parent !== root && root.contains(parent)) activityHeaders.push(read(parent));
  }
  const body = scope.first(BODY);
  const beforeBody = (node: Element) =>
    !body || Boolean(node.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING);
  const headerLabels = metadata('[aria-hidden="true"]').filter(beforeBody).slice(0, 48).map(read);
  const time = metadata('time')[0];
  const timestamp = metadata('[data-test-id*="timestamp"]')[0];
  const timestampText =
    time?.getAttribute('datetime')?.trim() || (time && read(time)) || (timestamp && read(timestamp)) || null;

  const linkHosts = [
    ...new Set(
      all<HTMLAnchorElement>('a[href]').flatMap((link) => {
        try {
          return [new URL(link.href).hostname.toLowerCase().replace(/\.+$/, '')];
        } catch {
          return [];
        }
      })
    )
  ];
  const images = all<HTMLImageElement>(IMAGE_SIGNAL_SELECTOR)
    .filter((image) => !image.closest(IMAGE_EXCLUDE_SELECTOR))
    .map((image) => ({ width: image.naturalWidth || image.width, height: image.naturalHeight || image.height }));
  const activityTypes = [root, ...metadata('[data-activity-type]')].flatMap(
    (node) => node.getAttribute('data-activity-type') ?? []
  );

  const recognizedContainer =
    !fallback &&
    (root.matches(
      'article, [role="article"], [data-view-name="feed-full-update"], .feed-shared-update-v2, .occludable-update'
    ) ||
      root.matches('[data-id^="urn:li:activity:"], [data-activity-urn^="urn:li:activity:"]') ||
      has(
        '[data-urn^="urn:li:activity:"], [data-urn^="urn:li:share:"], [data-urn^="urn:li:ugcPost:"], [data-view-tracking-scope*="UPDATE_SERVED"], a[href*="/feed/update/"]'
      ) ||
      (root.matches('[role="listitem"], li') && Boolean(profile || body || headers.length)));
  const explicitAd = marker(EXPLICIT_AD);
  return {
    textContent: normalizeText(text()),
    headerText: (headers.some((node) => !node.matches('h2')) ? activityHeaders.join(' ') : read(root)).slice(0, 420),
    activityHeaders,
    headerLabels,
    timestampText,
    actorTexts,
    actorLinks: profiles.map(read).filter(Boolean),
    profilePath: profile?.pathname || null,
    controlTexts,
    linkHosts,
    activityTypes,
    images,
    markers: {
      explicitAd,
      sponsored: explicitAd || marker(AD),
      // Match a control token, not the letters in download, read_more or add.
      promoted: marker(PROMOTED) || [root, ...metadata('[data-control-name]')].some((node) =>
        /(?:^|[^a-z0-9])ads?(?:$|[^a-z0-9])/i.test(node.getAttribute('data-control-name') ?? '')
      ),
      suggested: marker('[data-test-id*="suggested"], [data-view-name*="suggest"]'),
      recommendationModule: marker(MODULE),
      reshare: marker('[data-urn*="reshare"], [data-test-id*="reshare"], a[href*="reshare"]'),
      // A progress bar, document link or loose test ID is not independent
      // evidence of media in an unfamiliar component.
      video: has(recognizedContainer ? VIDEO : 'video'),
      poll: has(recognizedContainer ? POLL : 'form[action*="poll"]'),
      carousel: has(recognizedContainer ? CAROUSEL : '[aria-roledescription="carousel"]'),
      commentary: Boolean(body),
      recognizedContainer
    }
  };
}
