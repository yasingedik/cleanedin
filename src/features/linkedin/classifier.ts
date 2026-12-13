import type { PostObservations, Classification, EvidenceSource } from './observations';
import type { PostCategory, PostFacts } from './types';

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function compactText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function containsPromotedToken(value: string): boolean {
  const normalized = normalizeText(value);
  if (!normalized) {
    return false;
  }

  if (/\bpromoted\s+to\b/.test(normalized)) {
    return false;
  }

  if (/\bpromoted\b/.test(normalized)) {
    return true;
  }

  const compact = compactText(normalized);
  return compact.includes('promoted') && !compact.includes('promotedto');
}

function containsFollowersToken(value: string): boolean {
  const normalized = normalizeText(value);
  if (/\bfollowers?\b/.test(normalized)) {
    return true;
  }

  const compact = compactText(normalized);
  return compact.includes('follower') || compact.includes('followers');
}

function hasLikedActivitySignal(text: string): boolean {
  if (
    /\b(?:like|likes|liked)\s+this\b/.test(text) ||
    /\breacted\s+to\s+this\b/.test(text) ||
    /\band\s+\d+\s+other\s+connections?\s+(?:like|likes|liked)\s+this\b/.test(text)
  ) {
    return true;
  }

  const compactHeaderText = compactText(text);
  return (
    compactHeaderText.includes('likethis') ||
    compactHeaderText.includes('likedthis') ||
    compactHeaderText.includes('likesthis') ||
    compactHeaderText.includes('reactedtothis') ||
    /and\d+otherconnections?(?:like|likes|liked)this/.test(compactHeaderText)
  );
}

const REACTIONS = [
  ['liked', 'LIKE', ['likesthis', 'likedthis']],
  ['loved', 'LOVE', ['lovesthis', 'lovedthis']],
  ['supported', 'SUPPORT', ['supportsthis', 'supportedthis']],
  ['celebrated', 'CELEBRATE', ['celebratesthis', 'celebratedthis']],
  ['funny', 'FUNNY', ['findsthisfunny']],
  ['insightful', 'INSIGHTFUL', ['findsthisinsightful']],
  ['commented', 'COMMENT', ['commentedonthis', 'commentedthis']]
] as const;

export function hasExternalLink(hosts: readonly string[]): boolean {
  return hosts.some((host) => host !== 'linkedin.com' && !host.endsWith('.linkedin.com'));
}

function followsHeader(text: string): boolean {
  const compact = compactText(text);
  return (
    /\bfollows\b(?!\s+up\b)|\bfollowed\s+this\b/.test(text) ||
    (compact.includes('follows') && !compact.includes('followsup')) ||
    compact.includes('followedthis')
  );
}

export function classifyPost(source: PostObservations, facts: PostFacts): Classification {
  const { markers, activityTypes, activityHeaders } = source;
  const labels = new Set<PostCategory>();
  const evidence: Classification['evidence'] = {};
  function match(label: PostCategory, signal: EvidenceSource, found: boolean) {
    if (!found) return;
    labels.add(label);
    (evidence[label] ??= []).push(signal);
  }

  const lead = source.headerText.toLowerCase().slice(0, 360);
  const compact = lead.replace(/\s+/g, '');
  const head = lead.slice(0, 220);
  const prefix = compact.startsWith('feedpost');
  const context = prefix || facts.hasTimestamp || facts.connectionLevel !== null || /[•·|]/.test(head);
  function nearStart(tokens: readonly string[], offset = 120) {
    return tokens.some((token) => {
      const index = compact.indexOf(token);
      return index >= 0 && index <= offset;
    });
  }

  // Insertion order is the frozen priority, including ties between reactions.
  match('ad', 'structural', markers.sponsored || markers.promoted);
  const headerLabel =
    source.headerLabels.some((label) => normalizeText(label) === 'promoted') &&
    Boolean(source.profilePath) &&
    source.controlTexts.some((text) => /control menu|more options|follow/i.test(text));
  match('ad', 'header', headerLabel || activityHeaders.some(containsPromotedToken));
  match('ad', 'lead', !markers.commentary && containsPromotedToken(lead) && containsFollowersToken(lead));
  match('video', 'structural', markers.video);
  match('poll', 'structural', markers.poll);
  match('carousel', 'structural', markers.carousel);
  match('suggested', 'structural', markers.suggested);
  match('suggested', 'lead', nearStart(['feedpostsuggested'], 40) || head.includes('suggested'));
  match('recommendation', 'lead', nearStart(['feedpostrecommendedforyou', 'feedpostjobsrecommendedforyou'], 40));
  match('recommendation', 'module-text', markers.recommendationModule && lead.includes('recommended for you'));
  match('shared', 'structural', markers.reshare);
  match('shared', 'lead', context && nearStart(['repostedthis', 'resharedthis']));

  for (const [label, token, phrases] of REACTIONS) {
    match(label, 'activity-attribute', activityTypes.includes(token));
    match(label, 'lead', context && nearStart(phrases));
    if (label === 'liked') {
      match(
        label,
        'header',
        activityHeaders.some((line) => hasLikedActivitySignal(line.toLowerCase())) ||
          (prefix && hasLikedActivitySignal(head.split(/[•·|]/)[0]))
      );
    }
  }
  match('followed', 'relationship', facts.connectionLevel === 'following');
  match('followed', 'activity-attribute', activityTypes.includes('FOLLOW'));
  match(
    'followed',
    'header',
    activityHeaders.some((line) => followsHeader(line.toLowerCase()))
  );
  match('followed', 'lead', context && nearStart(['followedthis']));
  match(
    'image',
    'image-size',
    source.images.some(({ width, height }) => width * height >= 40_000 || width >= 220 || height >= 220)
  );
  match('link', 'external-host', hasExternalLink(source.linkHosts));

  const missing: Classification['missing'] = [];
  if (!facts.actorNames.length) missing.push('actor');
  if (!facts.connectionLevel) missing.push('connection');
  if (!source.profilePath && facts.profileType === 'other') missing.push('profile');
  if (facts.publishedAtMs === null) missing.push('timestamp');
  if (!facts.textContent) missing.push('text');
  const high =
    labels.size > 1 || labels.has('ad') || labels.has('video') || labels.has('poll') || labels.has('carousel');
  return {
    labels,
    evidence,
    missing,
    structure: markers.recognizedContainer ? 'recognized' : 'unknown',
    confidence: labels.size === 0 ? 'low' : high ? 'high' : 'medium'
  };
}
