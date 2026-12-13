export type { FilterAction, ValueFilterAction } from '../core/filtering';
export type * from '../features/linkedin/types';

// Legacy types kept for migration support.
export type FilterMode = 'hide_selected' | 'show_only_selected';
export type UnknownPolicy = 'show_unknown' | 'hide_unknown';
