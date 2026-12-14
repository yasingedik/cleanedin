import type { Decision, FilterAction, ValueFilterAction } from '../../core/filtering';

import type { ALL_CATEGORIES, CONNECTION_LEVELS, PROFILE_TYPES } from './definitions';

export type ConnectionLevel = typeof CONNECTION_LEVELS[number];
export type ProfileType = typeof PROFILE_TYPES[number];
export type PostCategory = typeof ALL_CATEGORIES[number];
export type ConnectionLevelActions = Record<ConnectionLevel, FilterAction>;
export type ProfileTypeActions = Record<ProfileType, FilterAction>;
export type CategoryActions = Record<PostCategory, FilterAction>;

export interface FilterSettingsSync {
  enabled: boolean;
  categoryActions: CategoryActions;
  showBadgeOnHidden: boolean;
  showInFeedOptionsPanel: boolean;
}

export interface FilterSettingsLocal {
  includeKeywords: string[];
  includeKeywordsAction: ValueFilterAction;
  excludeKeywords: string[];
  excludeKeywordsAction: ValueFilterAction;
  hiddenNames: string[];
  hiddenNamesAction: ValueFilterAction;
  connectionLevelActions: ConnectionLevelActions;
  profileTypeActions: ProfileTypeActions;
  ageFilter: { maxAgeDays: number | null; action: ValueFilterAction };
  debug: boolean;
  schemaVersion: number;
}

export interface FilterSettings extends FilterSettingsSync, FilterSettingsLocal {}

export interface PostFacts {
  structure: 'recognized' | 'unknown';
  textContent: string;
  leadText: string;
  actorNames: readonly string[];
  connectionLevel: ConnectionLevel | null;
  profileType: ProfileType | null;
  // Empty means unclassified. Retain classifier priority and tie order.
  labels: readonly PostCategory[];
  // An unparseable timestamp still supplies header evidence to the classifier.
  hasTimestamp: boolean;
  publishedAtMs: number | null;
}

export type DecisionReason =
  | { kind: 'category_match'; category: PostCategory }
  | { kind: 'include_keyword_miss'; missingKeywords: readonly string[] }
  | { kind: 'exclude_keyword_match'; matchedKeyword: string }
  | { kind: 'hidden_name_match'; matchedName: string }
  | { kind: 'connection_level_match'; matchedConnectionLevel: ConnectionLevel }
  | { kind: 'profile_type_match'; matchedProfileType: ProfileType }
  | { kind: 'age_exceeded'; ageLimitDays: number };

export interface PostDecision extends Decision<DecisionReason> {
  isUnknown: boolean;
}
