import type { PostDecision, PostFacts } from '../features/linkedin/types';

export type BadgeFacts = Pick<PostFacts, 'actorNames' | 'connectionLevel'>;

const CATEGORY_BADGE_LABELS = {
  ad: 'ads/promoted',
  suggested: 'suggested',
  recommendation: 'recommendation',
  liked: 'liked',
  loved: 'loved',
  supported: 'supported',
  celebrated: 'celebrated',
  funny: 'funny',
  insightful: 'insightful',
  commented: 'commented',
  followed: 'followed/following',
  shared: 'shared/reposted',
  video: 'video',
  poll: 'poll',
  image: 'image',
  link: 'link',
  carousel: 'carousel/document'
} as const;

const CONNECTION_LEVEL_LABELS = {
  following: 'following',
  first: '1st',
  second: '2nd',
  third_plus: '3rd+'
} as const;

const PROFILE_TYPE_LABELS = {
  individual: 'individual',
  company: 'company',
  group: 'group',
  other: 'other'
} as const;

const REACTION_CATEGORIES = new Set(['liked', 'loved', 'supported', 'celebrated', 'funny', 'insightful', 'commented']);

function formatActorName(raw: string | null): string | null {
  if (!raw) {
    return null;
  }

  const value = raw.trim();
  if (!value) {
    return null;
  }

  if (/[A-Z]/.test(value)) {
    return value;
  }

  return value
    .split(/\s+/)
    .map((token) => token.charAt(0).toUpperCase() + token.slice(1))
    .join(' ');
}

function getPrimaryActorName(post: BadgeFacts): string | null {
  return formatActorName(post.actorNames[0] ?? null);
}

function formatKeywordList(keywords: readonly string[]): string {
  return keywords
    .map((keyword) => keyword.trim())
    .filter(Boolean)
    .slice(0, 3)
    .map((keyword) => `"${keyword}"`)
    .join(', ');
}

function getBadgeTone({ primaryReason: reason }: PostDecision): string {
  switch (reason?.kind) {
    case 'category_match':
      if (reason.category === 'ad') return 'ad';
      if (reason.category === 'suggested' || reason.category === 'recommendation') return 'suggested';
      if (REACTION_CATEGORIES.has(reason.category)) return 'reaction';
      return reason.category === 'followed' ? 'connection' : 'media';
    case 'connection_level_match':
      return 'connection';
    case 'profile_type_match':
      return 'profile';
    case 'hidden_name_match':
      return 'name';
    case 'age_exceeded':
      return 'age';
    case 'include_keyword_miss':
    case 'exclude_keyword_match':
      return 'keyword';
    default:
      return 'generic';
  }
}

function badgeText(post: BadgeFacts, { primaryReason: reason }: PostDecision): string {
  switch (reason?.kind) {
    case 'category_match': {
      const { category } = reason;
      const actorName = getPrimaryActorName(post);
      if (category === 'followed' && post.connectionLevel) {
        return `Post hidden (${CONNECTION_LEVEL_LABELS[post.connectionLevel]})`;
      }
      if (category === 'followed' && actorName) return `Post hidden: followed by ${actorName}`;
      if (REACTION_CATEGORIES.has(category) && actorName) {
        return `Post hidden: ${CATEGORY_BADGE_LABELS[category]} by ${actorName}`;
      }
      return `Post hidden: ${CATEGORY_BADGE_LABELS[category]}`;
    }
    case 'connection_level_match':
      return `Post hidden (${CONNECTION_LEVEL_LABELS[reason.matchedConnectionLevel]})`;
    case 'profile_type_match':
      return `Post hidden (${PROFILE_TYPE_LABELS[reason.matchedProfileType]})`;
    case 'age_exceeded': {
      const days = reason.ageLimitDays;
      return `Post hidden (older than ${days} day${days === 1 ? '' : 's'})`;
    }
    case 'hidden_name_match': {
      const name = formatActorName(reason.matchedName) ?? getPrimaryActorName(post);
      return name ? `Post hidden (name: ${name})` : 'Post hidden (name filter)';
    }
    case 'exclude_keyword_match':
      return `Post hidden (keyword: "${reason.matchedKeyword}")`;
    case 'include_keyword_miss':
      return `Post hidden (missing include: ${formatKeywordList(reason.missingKeywords)})`;
    default:
      return 'Post hidden (rule match)';
  }
}

export function createHiddenBadge(root: HTMLElement, postId: string, reveal: () => void) {
  const doc = root.ownerDocument;
  const element = doc.createElement('div');
  element.className = 'cleanedin-badge';
  element.dataset.cleanedinBadgeFor = postId;
  element.dataset.cleanedinUi = '1';

  const text = doc.createElement('span');
  const button = doc.createElement('button');
  button.type = 'button';
  button.textContent = 'Show once';
  button.addEventListener('click', reveal);
  element.append(text, button);

  return {
    update(facts: BadgeFacts, decision: PostDecision) {
      const label = badgeText(facts, decision);
      const tone = getBadgeTone(decision);
      if (text.textContent !== label) text.textContent = label;
      if (element.dataset.cleanedinTone !== tone) element.dataset.cleanedinTone = tone;
      if (root.previousElementSibling !== element) root.before(element);
    },
    dispose() {
      button.removeEventListener('click', reveal);
      element.remove();
    }
  };
}
