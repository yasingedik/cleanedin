import { combineMatches, exceedsAge, firstKeyword, firstNameMatch } from '../../core/filtering';
import type { DecisionReason, FilterSettings, PostDecision, PostFacts } from './types';

// Structural typing otherwise accepts a variable that spreads a DOM handle
// into the facts object. Keep this boundary closed to all additional fields.
type FactsOnly<T extends PostFacts> = T & Record<Exclude<keyof T, keyof PostFacts>, never>;

export function decidePostVisibility<T extends PostFacts>(
  post: FactsOnly<T>,
  settings: FilterSettings,
  nowMs: number
): PostDecision {
  const isUnknown = post.labels.length === 0;
  if (!settings.enabled) return { ...combineMatches<DecisionReason>([]), isUnknown };

  const categories: DecisionReason[] = [];
  for (const category of post.labels) {
    if (settings.categoryActions[category] === 'hide') categories.push({ kind: 'category_match', category });
  }

  // A missing keyword is not evidence when the post body may be incomplete.
  const includeMiss =
    post.structure === 'recognized' &&
    settings.includeKeywordsAction === 'hide' &&
    settings.includeKeywords.length > 0 &&
    !firstKeyword(post.textContent, settings.includeKeywords);
  const keyword = settings.excludeKeywordsAction === 'hide'
    ? firstKeyword(post.textContent, settings.excludeKeywords) : null;
  const name = settings.hiddenNamesAction === 'hide'
    ? firstNameMatch(settings.hiddenNames, post.actorNames, [post.leadText, post.textContent.slice(0, 520)]) : null;
  const { connectionLevel, profileType } = post;
  const { maxAgeDays, action } = settings.ageFilter;

  // Explanation priority is independent of the order used to render badges.
  const decision = combineMatches<DecisionReason>([
    categories,
    includeMiss ? [{ kind: 'include_keyword_miss', missingKeywords: settings.includeKeywords.slice(0, 3) }] : [],
    keyword ? [{ kind: 'exclude_keyword_match', matchedKeyword: keyword }] : [],
    name ? [{ kind: 'hidden_name_match', matchedName: name }] : [],
    connectionLevel && settings.connectionLevelActions[connectionLevel] === 'hide'
      ? [{ kind: 'connection_level_match', matchedConnectionLevel: connectionLevel }] : [],
    profileType && settings.profileTypeActions[profileType] === 'hide'
      ? [{ kind: 'profile_type_match', matchedProfileType: profileType }] : [],
    action === 'hide' && maxAgeDays !== null && exceedsAge(post.publishedAtMs, maxAgeDays, nowMs)
      ? [{ kind: 'age_exceeded', ageLimitDays: maxAgeDays }] : []
  ]);
  return { ...decision, isUnknown };
}
