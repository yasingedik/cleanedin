import type { DecisionReason, PostDecision, PostFacts } from '../features/linkedin/types';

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

// This disclosure lives in page DOM. Never copy free text, names, list
// entries or configured thresholds into the additional explanation.
function ruleLabel(reason: DecisionReason): string {
  switch (reason.kind) {
    case 'category_match': return 'Category: ' + CATEGORY_BADGE_LABELS[reason.category];
    case 'include_keyword_miss': return 'No included keyword found';
    case 'exclude_keyword_match': return 'Excluded keyword found';
    case 'hidden_name_match': return 'Hidden name found';
    case 'connection_level_match': return 'Connection level';
    case 'profile_type_match': return 'Profile type';
    case 'age_exceeded': return 'Older than the age limit';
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
  const description = doc.createElement('div');
  description.append(text);
  let disclosure: { details: HTMLDetailsElement; list: HTMLOListElement } | undefined;
  function explain(decision: PostDecision, debug: boolean) {
    if (!debug) {
      if (disclosure?.details.contains(doc.activeElement)) button.focus({ preventScroll: true });
      disclosure?.details.remove();
      disclosure = undefined;
      return;
    }
    if (!disclosure) {
      const details = doc.createElement('details');
      const summary = doc.createElement('summary');
      summary.textContent = 'Why hidden?';
      const list = doc.createElement('ol');
      details.append(summary, list);
      description.append(details);
      disclosure = { details, list };
    }
    const { list } = disclosure;
    const labels = decision.reasons.map(ruleLabel);
    if (list.childElementCount === labels.length &&
        labels.every((label, i) => list.children[i].textContent === label)) return;
    list.replaceChildren(...labels.map((label) => {
      const item = doc.createElement('li');
      item.textContent = label;
      return item;
    }));
  }

  function showOnce() {
    const focused = doc.activeElement === button;
    reveal();
    if (!focused || element.isConnected || !root.isConnected) return;
    // Continue keyboard navigation inside the post without changing its tab order.
    const target = root.querySelector<HTMLElement>(
      'a[href], button:not(:disabled), input:not(:disabled):not([type=hidden]), [tabindex="0"]'
    );
    (target ?? root).focus({ preventScroll: true });
  }
  button.addEventListener('click', showOnce);
  element.append(description, button);

  return {
    update(facts: BadgeFacts, decision: PostDecision, debug: boolean) {
      explain(decision, debug);
      const label = badgeText(facts, decision);
      const tone = getBadgeTone(decision);
      if (text.textContent !== label) {
        text.textContent = label;
        button.setAttribute('aria-description', label);
      }
      if (element.dataset.cleanedinTone !== tone) element.dataset.cleanedinTone = tone;
      if (root.previousElementSibling !== element) root.before(element);
    },
    dispose() {
      button.removeEventListener('click', showOnce);
      element.remove();
    }
  };
}
